import dayjs from "dayjs";
import Swal from "sweetalert2";
import { performanceService } from "@services/performanceService.js";
import { bookingService } from "@services/bookingService.js";
import { buildSeatStatusMap } from "@utils/seatStatusCalculator.js";
import { getSectionColor } from "@utils/colors.js";
import { keyboard } from "@utils/ui/keyboard.js";
import { notify } from "@utils/ui/notification.js";
import { URLQueryManager } from "@utils/core/URLQueryManager.js";

export const seatDataMethods = {
  initURLQueryManager() {
    this.urlQueryManager = new URLQueryManager({
      performanceId: null,
      showtimeId: null,
    });

    this.unsubscribeURLChanges = this.urlQueryManager.subscribe(
      async (params) => {
        await this.handleURLParamsChange(params);
      }
    );
  },

  async handleURLParamsChange(params) {
    const { performanceId, showtimeId } = params;
    const $performanceSelect = $("#performanceSelect");
    const currentPerformanceId = $performanceSelect.val();

    if (performanceId && String(performanceId) !== String(currentPerformanceId)) {
      $performanceSelect.val(performanceId);
      await this.fetchDataWithLoading(
        () => this.handlePerformanceChange(
          { target: { value: performanceId } },
          { skipURLUpdate: true }
        ),
        "Loading performance..."
      );
    }

    if (showtimeId && this.selectedPerformance) {
      const showtimeIndex = this.selectedPerformance.showtimes?.findIndex(
        (st) => String(st.id || st.showtimeId) === String(showtimeId)
      );

      if (showtimeIndex !== -1) {
        const $showtimeSelect = $("#showtimeSelect");
        const currentShowtimeIndex = $showtimeSelect.val();

        if (String(showtimeIndex) !== String(currentShowtimeIndex)) {
          $showtimeSelect.val(showtimeIndex);
          await this.handleShowtimeChange(
            { target: { value: showtimeIndex } },
            { skipURLUpdate: true }
          );
        }
      }
    }
  },

  async fetchDataWithLoading(fetchFn, loadingMessage = "Loading...") {
    this.releaseMainMap();
    const $container = $("#seatMapContainer");
    const originalContent = $container.html();

    $container.html(`
      <div class="flex flex-col items-center justify-center min-h-[400px]">
        <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mb-4"></div>
        <p class="text-gray-600">${loadingMessage}</p>
      </div>
    `);

    try {
      await fetchFn();
    } catch (error) {
      console.error("Error fetching data:", error);
      $container.html(`
        <div class="flex flex-col items-center justify-center min-h-[400px]">
          <i class="fas fa-exclamation-triangle text-red-500 text-4xl mb-4"></i>
          <p class="text-red-600 mb-4">Failed to load data</p>
          <button id="retryFetchBtn" class="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors">
            <i class="fas fa-redo mr-2"></i>Retry
          </button>
        </div>
      `);

      $("#retryFetchBtn").on("click", () => {
        this.fetchDataWithLoading(fetchFn, loadingMessage);
      });
    }
  },

  async handleURLParameters() {
    const params = this.urlQueryManager.getParams();
    const { performanceId, showtimeId } = params;

    if (performanceId) {
      const $performanceSelect = $("#performanceSelect");
      const optionExists = $performanceSelect.find(`option[value="${performanceId}"]`).length > 0;

      if (optionExists) {
        $performanceSelect.val(performanceId);
        await this.handlePerformanceChange(
          { target: { value: performanceId } },
          { skipURLUpdate: true }
        );

        if (showtimeId && this.selectedPerformance) {
          const showtimeIndex = this.selectedPerformance.showtimes?.findIndex(
            (st) => String(st.id || st.showtimeId) === String(showtimeId)
          );

          if (showtimeIndex !== -1) {
            const $showtimeSelect = $("#showtimeSelect");
            $showtimeSelect.val(showtimeIndex);
            await this.handleShowtimeChange(
              { target: { value: showtimeIndex } },
              { skipURLUpdate: true }
            );
          } else {
            notify.warning("Invalid showtime ID in URL, using default");
            this.urlQueryManager.removeParam("showtimeId", { silent: true, replaceState: true });
          }
        }
      } else {
        notify.warning("Invalid performance ID in URL, using default");
        this.urlQueryManager.clearAll({ silent: true, replaceState: true });
      }
    }
  },

  updateURLParams(performanceId, showtimeId) {
    if (!this.urlQueryManager) {return;}

    const params = {};
    if (performanceId) {
      params.performanceId = performanceId;
    }
    if (showtimeId) {
      params.showtimeId = showtimeId;
    }

    this.urlQueryManager.setParams(params, { silent: true });
  },

  clearURLParams() {
    if (!this.urlQueryManager) {return;}
    this.urlQueryManager.clearAll({ silent: true });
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
      if (this.selectedShowtime) {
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

  async loadPerformances() {
    try {
      const performances = await performanceService.getAll();
      const $select = $("#performanceSelect");

      performances.forEach((perf) => {
        $select.append(`
          <option value="${perf.id}">${perf.title} - ${perf.composer}</option>
        `);
      });
    } catch (error) {
      console.error("Error loading performances:", error);
      notify.error("Failed to load performances");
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

  async handlePerformanceChange(e, options = {}) {
    const { skipURLUpdate = false } = options;
    const performanceId = parseInt(e.target.value);

    if (!performanceId) {
      this.releaseMainMap();
      $("#showtimeSelectContainer").addClass("hidden");
      $("#statsContainer").addClass("hidden");
      $("#actionsContainer").addClass("hidden");
      $("#seatMapContainer").html(`
        <div class="text-center text-gray-400">
          <i class="fas fa-chair text-6xl mb-4"></i>
          <p class="text-lg">Select a performance and showtime to view the seat map</p>
        </div>
      `);
      this.selectedPerformance = null;
      this.selectedShowtime = null;
      if (!skipURLUpdate) {
        this.clearURLParams();
      }
      return;
    }

    try {
      const performance = await performanceService.getById(performanceId);
      this.selectedPerformance = performance;

      const $showtimeSelect = $("#showtimeSelect");
      $showtimeSelect
        .empty()
        .append("<option value=\"\">Select a showtime...</option>");

      if (performance.showtimes && performance.showtimes.length > 0) {
        performance.showtimes.forEach((showtime, index) => {
          const dateTime = dayjs(showtime.dateTime).format(
            "MMM D, YYYY h:mm A"
          );
          $showtimeSelect.append(`
            <option value="${index}">${dateTime} - ${showtime.venueName || "Venue TBA"
            }</option>
          `);
        });
        $("#showtimeSelectContainer").removeClass("hidden");
      } else {
        notify.warning("This performance has no showtimes configured");
      }

      if (!skipURLUpdate) {
        this.updateURLParams(performanceId, null);
      }
    } catch (error) {
      console.error("Error loading performance:", error);
      notify.error("Failed to load performance details");
    }
  },

  async handleShowtimeChange(e, options = {}) {
    const { skipURLUpdate = false } = options;
    const showtimeIndex = parseInt(e.target.value);

    if (isNaN(showtimeIndex)) {
      this.releaseMainMap();
      $("#statsContainer").addClass("hidden");
      $("#actionsContainer").addClass("hidden");
      $("#legendContainer").addClass("hidden");
      this.selectedShowtime = null;
      this.seatStatusMap = null;
      this.bookingsData = null;
      this.bookingsLoaded = false;
      if (!skipURLUpdate && this.selectedPerformance) {
        this.updateURLParams(this.selectedPerformance.id, null);
      }
      return;
    }

    this.selectedShowtime = this.selectedPerformance.showtimes[showtimeIndex];

    if (!await this.loadBookingDataForShowtime()) {return;}

    this.renderSeatMap();
    this.updateStats();
    $("#statsContainer").removeClass("hidden");
    $("#actionsContainer").removeClass("hidden");
    $("#legendContainer").removeClass("hidden");

    if (!skipURLUpdate) {
      const showtimeId = this.selectedShowtime.id || this.selectedShowtime.showtimeId;
      this.updateURLParams(this.selectedPerformance.id, showtimeId);
    }
  },

  async loadBookingDataForShowtime() {
    if (!this.selectedPerformance || !this.selectedShowtime) {
      this.seatStatusMap = new Map();
      this.bookingsData = [];
      this.bookingsLoaded = false;
      return false;
    }

    const performanceId = this.selectedPerformance.id;
    const showtimeId = this.selectedShowtime.id ?? this.selectedShowtime.showtimeId;

    this.releaseMainMap();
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
      const bookings = await bookingService.fetchBookingsByShowtime(
        performanceId,
        showtimeId
      );

      this.bookingsData = bookings;
      const seatMap = this.selectedPerformance.seatMap;
      this.seatStatusMap = buildSeatStatusMap(bookings, seatMap, showtimeId);
      this.bookingsLoaded = true;
      this.bookingsLoading = false;
      return true;
    } catch (error) {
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
      { value: "reserved", label: "Reserved", color: "#f59e0b" },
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
      sectionTypes = pricingSections
        .filter(section => section && (section.sectionName || section.section))
        .map((section, index) => ({
          value: `section-${index}`,
          label: section.sectionName || section.section || `Section ${index + 1}`,
          color: this.getSectionColor(index),
          sectionIndex: index,
        }));
    }

    return [...systemTypes, ...sectionTypes];
  },
};
