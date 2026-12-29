import dayjs from "dayjs";
import Swal from "sweetalert2";
import { performanceService } from "@services/performanceService.js";
import { bookingService } from "@services/bookingService.js";
import { buildSeatStatusMap, claimUnlistedOccupiedSeats } from "@utils/seatStatusCalculator.js";
import { keyboard } from "@utils/ui/keyboard.js";
import { notify } from "@utils/ui/notification.js";
import { URLQueryManager } from "@utils/core/URLQueryManager.js";
import { getPricingSectionName } from "@utils/booking/pricing.js";

export const seatDataMethods = {
  initURLQueryManager() {
    const manager = new URLQueryManager({ performanceId: null, showtimeId: "" });
    this.urlQueryManager = manager;
    this.unsubscribeURLChanges = manager.subscribe((params) => {
      this.handleURLParamsChange(params).catch((error) => {
        if (this.urlQueryManager === manager) {
          console.error("Error restoring seat selection:", error);
          notify.error("Failed to restore seat selection");
        }
      });
    });
  },

  async handleURLParamsChange({ performanceId, showtimeId }) {
    const select = document.getElementById("performanceSelect");
    if (!select) {return;}
    const target = String(performanceId ?? "");
    select.value = target;
    const options = { skipURLUpdate: true };

    if (!target || select.value !== target) {
      select.value = "";
      if (target || showtimeId) {
        if (target) {notify.warning("Invalid performance ID in URL");}
        this.urlQueryManager?.setParams(
          { performanceId: null, showtimeId: null }, { silent: true, replaceState: true }
        );
      }
      if (this.selectedPerformance || this.performanceLoad) {
        await this.handlePerformanceChange({ target: select }, options);
      }
      return;
    }

    if (target !== String(this.selectedPerformance?.id)) {
      const loading = this.handlePerformanceChange({ target: select }, options);
      const request = this.performanceLoad;
      if (!await loading || this.performanceLoad !== request) {return;}
    }

    const showtimeSelect = document.getElementById("showtimeSelect");
    if (!showtimeSelect) {return;}
    const showtimes = this.selectedPerformance?.showtimes ?? [];
    const showtimeTarget = String(showtimeId ?? "");
    const index = showtimeTarget
      ? showtimes.findIndex((showtime) => String(showtime.id ?? showtime.showtimeId) === showtimeTarget)
      : -1;
    showtimeSelect.value = index < 0 ? "" : String(index);

    if (index < 0) {
      if (showtimeTarget) {
        notify.warning("Invalid showtime ID in URL");
        this.urlQueryManager?.removeParam("showtimeId", { silent: true, replaceState: true });
      }
      if (this.selectedShowtime) {await this.handleShowtimeChange({ target: showtimeSelect }, options);}
      return;
    }

    if (showtimes[index] !== this.selectedShowtime || (!this.bookingsLoaded && !this.bookingsLoading)) {
      await this.handleShowtimeChange({ target: showtimeSelect }, options);
    }
  },

  updateURLParams(performanceId, showtimeId) {
    this.urlQueryManager?.setParams({ performanceId, showtimeId }, { silent: true });
  },

  setupKeyboardShortcuts() {
    keyboard.unbindAll();

    keyboard.bind("shift+/", () => {
      notify.info(
        "Keyboard shortcuts: Ctrl+S (Save), Ctrl+F (Focus Search), Ctrl+P (Report), ESC (Close)"
      );
    });

    keyboard.bind("ctrl+s, command+s", (e) => {
      e.preventDefault();
      this.saveSeatEditorDraft();
    });

    keyboard.bind("ctrl+z, command+z", (e) => {
      e.preventDefault();
      notify.info("Undo not implemented yet");
    });

    keyboard.bind("ctrl+f, command+f", (e) => {
      e.preventDefault();
      $("#performanceSelect").focus();
    });

    keyboard.bind("ctrl+p, command+p", (e) => {
      e.preventDefault();
      if (this.bookingsLoaded) {
        this.generateReport();
      }
    });

    keyboard.bind("delete, backspace", () => {
      notify.info("Select seats in Edit Seats mode to block them");
    });

    keyboard.bind("esc", () => {
      Swal.close();
    });
  },

  async loadPerformances(select, mount) {
    const isCurrent = () => this.seatsMount === mount && select.isConnected &&
      document.getElementById("performanceSelect") === select;
    try {
      const performances = await performanceService.getAll();
      if (!isCurrent()) {return false;}
      const options = document.createDocumentFragment();
      for (const performance of performances) {
        options.append(new window.Option(`${performance.title} - ${performance.composer}`, performance.id));
      }
      select.append(options);
      return true;
    } catch (error) {
      if (isCurrent()) {
        console.error("Error loading performances:", error);
        notify.error("Failed to load performances");
      }
      return false;
    }
  },

  setupEventListeners() {
    $("#performanceSelect").off("change").on("change", (e) =>
      this.handlePerformanceChange(e)
    );
    $("#showtimeSelect").off("change").on("change", async (e) => await this.handleShowtimeChange(e));
    $("#editSeatsBtn").off("click").on("click", () => this.editSeats());
    $("#advancedSelectionBtn").off("click").on("click", () => this.advancedSelection());
    $("#batchOperationsBtn").off("click").on("click", () => this.batchOperations());
    $("#generateReportBtn").off("click").on("click", () => this.generateReport());
    $("#exportSeatsBtn").off("click").on("click", () => this.exportSeatMap());
  },

  resetShowtimeSelection() {
    this.bookingLoad = null;
    this.selectedShowtime = null;
    this.bookingsData = null;
    this.seatStatusMap = null;
    this.bookingsLoading = false;
    this.bookingsLoaded = false;
    this.releaseMainMap();
    $("#statsContainer, #actionsContainer, #legendContainer").addClass("hidden");
    $("#seatMapContainer").html(`
      <div class="text-center text-gray-400">
        <i class="fas fa-chair text-6xl mb-4"></i>
        <p class="text-lg">Select a performance and showtime to view the seat map</p>
      </div>
    `);
  },

  async handlePerformanceChange(e, options = {}) {
    const { skipURLUpdate = false } = options;
    const performanceId = parseInt(e.target.value);

    const request = performanceId ? Symbol() : null;
    this.performanceLoad = request;
    this.selectedPerformance = null;
    this.resetShowtimeSelection();
    $("#showtimeSelectContainer").addClass("hidden");

    if (!performanceId) {
      if (!skipURLUpdate) {
        this.updateURLParams(null, null);
      }
      return false;
    }

    try {
      const performance = await performanceService.getById(performanceId);
      if (this.performanceLoad !== request) {return false;}
      this.selectedPerformance = performance;

      const $showtimeSelect = $("#showtimeSelect");
      $showtimeSelect
        .empty()
        .append(new window.Option("Select a showtime...", ""));

      if (performance.showtimes && performance.showtimes.length > 0) {
        performance.showtimes.forEach((showtime, index) => {
          const dateTime = dayjs(showtime.dateTime).format(
            "MMM D, YYYY h:mm A"
          );
          $showtimeSelect.append(new window.Option(`${dateTime} - ${showtime.venueName || "Venue TBA"}`, index));
        });
        $("#showtimeSelectContainer").removeClass("hidden");
      } else {
        notify.warning("This performance has no showtimes configured");
      }

      if (!skipURLUpdate) {
        this.updateURLParams(performanceId, null);
      }
      return true;
    } catch (error) {
      if (this.performanceLoad !== request) {return false;}
      console.error("Error loading performance:", error);
      notify.error("Failed to load performance details");
      return false;
    }
  },

  async handleShowtimeChange(e, options = {}) {
    const { skipURLUpdate = false } = options;
    const performance = this.selectedPerformance;
    const showtime = performance?.showtimes?.[parseInt(e.target.value)];

    if (!showtime) {
      this.resetShowtimeSelection();
      if (!skipURLUpdate && performance) {
        this.updateURLParams(performance.id, null);
      }
      return;
    }

    this.selectedShowtime = showtime;

    const loading = this.loadBookingDataForShowtime();
    const request = this.bookingLoad;
    if (!await loading || this.bookingLoad !== request) {return;}

    this.renderSeatMap();
    this.updateStats();
    $("#statsContainer").removeClass("hidden");
    $("#actionsContainer").removeClass("hidden");
    $("#legendContainer").removeClass("hidden");

    if (!skipURLUpdate) {
      this.updateURLParams(performance.id, showtime.id ?? showtime.showtimeId);
    }
  },

  async loadBookingDataForShowtime() {
    const performance = this.selectedPerformance;
    const showtime = this.selectedShowtime;
    if (!performance || !showtime) {return false;}
    const showtimeId = showtime.id ?? showtime.showtimeId;
    const request = Symbol();
    this.bookingLoad = request;

    this.releaseMainMap();
    this.bookingsData = null;
    this.seatStatusMap = null;
    this.bookingsLoading = true;
    this.bookingsLoaded = false;
    $("#statsContainer, #actionsContainer, #legendContainer").addClass("hidden");

    $("#seatMapContainer").html(`
      <div class="flex flex-col items-center justify-center min-h-[400px]">
        <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mb-4"></div>
        <p class="text-gray-600">Loading booking data...</p>
      </div>
    `);

    try {
      const [bookings, availability] = await Promise.all([
        bookingService.fetchBookingsByShowtime(performance.id, showtimeId),
        performanceService.getAvailability(performance.id, showtimeId),
      ]);
      if (this.bookingLoad !== request) {return false;}
      const occupiedSeatIds = availability?.availability?.occupiedSeatIds;
      if (!Array.isArray(occupiedSeatIds)) {
        throw new Error("Availability response did not include occupied seats");
      }

      this.bookingsData = bookings;
      this.seatStatusMap = claimUnlistedOccupiedSeats(
        buildSeatStatusMap(bookings, performance.seatMap, showtimeId),
        occupiedSeatIds,
      );
      this.bookingsLoaded = true;
      this.bookingsLoading = false;
      return true;
    } catch (error) {
      if (this.bookingLoad !== request) {return false;}
      console.error("Error loading booking data:", error);
      this.bookingsData = [];
      this.seatStatusMap = new Map();
      this.bookingsLoaded = false;
      this.bookingsLoading = false;
      $("#seatMapContainer").html("<p class=\"text-red-700 p-6\">Failed to load booking data. Select the showtime again to retry.</p>");
      notify.error("Failed to load booking data");
      return false;
    }
  },

  getSeatTypes() {
    const performance = this.selectedPerformance;
    const venue = performance?.venue;
    const venueLayout = venue?.layout;

    const systemTypes = [
      { value: "available", label: "Available", color: "#10b981" },
      { value: "blocked", label: "Blocked", color: "#ef4444" },
    ];

    let sectionTypes = [];

    if (venueLayout?.sections && venueLayout.sections.length > 0) {
      sectionTypes = venueLayout.sections.map((section, index) => ({
        value: `section-${index}`,
        label: section.name || `Section ${index + 1}`,
        color: this.getSectionColor(index),
        sectionIndex: index,
        sectionName: section.name,
      }));
    } else {
      const pricingSections = performance?.pricingSections || [];
      sectionTypes = pricingSections.flatMap((section, index) => {
        const label = getPricingSectionName(section);
        return label ? [{
          value: `section-${index}`,
          label,
          color: this.getSectionColor(index),
          sectionIndex: index,
        }] : [];
      });
    }

    return [...systemTypes, ...sectionTypes];
  },
};
