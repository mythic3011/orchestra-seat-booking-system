import { hasShowtimeId } from "@utils/bookingInventory.js";
import dayjs from "dayjs";
import isEqual from "lodash/isEqual.js";
import { SeatMap } from "@components/booking/SeatMap.js";
import { buildSeatStatusMap, buildSeatDetails, claimUnlistedOccupiedSeats, getSeatColor, getSeatStatus, normalizeOccupiedSeatIds } from "@utils/seatStatusCalculator.js";
import { bookingService } from "@services/bookingService.js";
import { performanceService } from "@services/performanceService.js";
import { initSeatMapPanzoom } from "@utils/panzoomSeatMap.js";
import { SeatMapTooltip } from "@utils/ui/seatMapTooltip.js";
import { escapeHtml } from "@utils/utils.js";

export const seatMapMethods = {
  renderLoadingState() {
    return `
      <div class="text-center py-12">
        <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-indigo-50 mb-4">
          <i class="fas fa-spinner fa-spin text-4xl text-indigo-600"></i>
        </div>
        <p class="text-gray-700 font-semibold text-lg">Loading booking data...</p>
        <p class="text-sm text-gray-500 mt-2">Please wait while we fetch seat availability</p>
      </div>
    `;
  },

  renderSeatMapError(errorMessage) {
    const contentContainer = document.getElementById("seat-map-content");
    if (!contentContainer) {return;}

    contentContainer.innerHTML = `
      <div class="text-center py-12">
        <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-red-50 mb-4">
          <i class="fas fa-exclamation-triangle text-4xl text-red-500"></i>
        </div>
        <p class="text-gray-900 font-bold text-lg mb-2">Failed to Load Booking Data</p>
        <p class="text-sm text-gray-600 mb-6 max-w-md mx-auto">${escapeHtml(errorMessage || "An error occurred while fetching booking information. Please try again.")}</p>
        <button
          id="retry-booking-load"
          class="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-all duration-200 font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 shadow-md hover:shadow-lg"
        >
          <i class="fas fa-redo mr-2"></i>
          Try Again
        </button>
      </div>
    `;

    const retryButton = document.getElementById("retry-booking-load");
    if (retryButton) {
      retryButton.addEventListener("click", () => {
        this._bookingsLoaded = false;
        this._bookingsData = null;
        this._bookingsError = null;
        this.loadBookingData();
      });
    }
  },

  async renderSeatMapForShowtime(showtimeId) {
    this.cleanupSeatMapView();
    const renderToken = Symbol();
    this._seatMapRender = renderToken;
    if (!this._bookingsData) {
      const contentContainer = document.getElementById("seat-map-content");
      if (contentContainer) {
        contentContainer.innerHTML = `
          <div class="text-center py-8 text-gray-500">
            <p>No booking data available</p>
          </div>
        `;
      }
      return;
    }

    if (!this._currentPerformance?.seatMap) {
      const contentContainer = document.getElementById("seat-map-content");
      if (contentContainer) {
        contentContainer.innerHTML = `
          <div class="text-center py-12">
            <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-yellow-50 mb-4">
              <i class="fas fa-exclamation-circle text-4xl text-yellow-500"></i>
            </div>
            <p class="text-gray-900 font-bold text-lg mb-2">Seat Map Not Configured</p>
            <p class="text-sm text-gray-600 mt-2 max-w-md mx-auto">
              This performance doesn't have a seat map configured.
            </p>
          </div>
        `;
      }
      return;
    }


    const contentContainer = document.getElementById("seat-map-content");
    if (!contentContainer) {return;}
    const performance = this._currentPerformance;
    contentContainer.innerHTML = this.renderLoadingState();
    try {
      const availability = await performanceService.getAvailability(performance.id, showtimeId);
      if (this._seatMapRender !== renderToken) {return;}
      const occupiedSeatIds = availability?.availability?.occupiedSeatIds;
      if (!Array.isArray(occupiedSeatIds)) {
        throw new Error("Availability response did not include occupied seats");
      }
      this._occupiedSeatIds = normalizeOccupiedSeatIds(occupiedSeatIds);
      contentContainer.innerHTML = this.renderSeatMapViewerContent(showtimeId, this._bookingsData);

      const container = contentContainer.querySelector(".seat-map-container");
      this._seatMapSetupTimer = setTimeout(() => {
        this._seatMapSetupTimer = null;
        if (this._currentPerformance !== performance || !container?.isConnected ||
            !contentContainer.contains(container)) {return;}
        this.attachSeatMapTooltip(container);
        this.attachSeatClickHandlers(container);
        this._panzoomInstance = initSeatMapPanzoom(container);
      }, 100);
      this.startBookingPolling();
    } catch (error) {
      if (this._seatMapRender !== renderToken) {return;}
      console.error("Failed to load seat availability:", error);
      this._occupiedSeatIds = null;
      this.renderSeatMapError("Seat availability could not be loaded.");
    }
  },

  cleanupSeatMapView() {
    this._seatMapRender = null;
    clearTimeout(this._seatMapSetupTimer);
    this._seatMapSetupTimer = null;
    if (this._panzoomInstance) {
      this._panzoomInstance.dispose();
      this._panzoomInstance = null;
    }
    if (this._seatMapTooltip) {
      this._seatMapTooltip.destroy();
      this._seatMapTooltip = null;
    }
  },

  attachSeatMapTooltip(container) {
    if (!this._seatMapTooltip) {
      this._seatMapTooltip = new SeatMapTooltip("seat-tooltip-performance");
    }
    const seatDetails = this.buildIndexedSeatDetails(this._currentPerformance?.seatMap);
    this._seatMapTooltip.attach(container, this._seatStatusMap, seatDetails);
  },

  buildIndexedSeatDetails(seatMap) {
    const performance = this._currentPerformance;
    const pricingSections = performance?.pricingSections ?? this._currentTicketTypes;
    const seatDetails = buildSeatDetails(seatMap, this._seatStatusMap, pricingSections);
    for (const detail of Object.values(seatDetails)) {
      if (detail.status === "blocked") {detail.updatedAt = performance?.updatedAt;}
    }
    return seatDetails;
  },

  renderSeatMapViewerContent(showtimeId, bookings) {
    const performance = this._currentPerformance;

    if (!performance || !performance.seatMap) {
      return `
        <div class="text-center py-12">
          <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-yellow-50 mb-4">
            <i class="fas fa-exclamation-circle text-4xl text-yellow-500"></i>
          </div>
          <p class="text-gray-900 font-bold text-lg mb-2">Seat Map Not Configured</p>
          <p class="text-sm text-gray-600 mt-2 max-w-md mx-auto">
            This performance doesn't have a seat map configured. Please configure the venue layout in the performance settings to view seat availability.
          </p>
        </div>
      `;
    }

    const seatMap = performance.seatMap;

    console.log("Building seat status map with:", {
      bookingsCount: bookings.length,
      seatMapType: seatMap.sections ? "sectioned" : "simple",
      seatMapRows: seatMap.rows,
      seatMapSeatsPerRow: seatMap.seatsPerRow || seatMap.seats,
      seatMapTotal: seatMap.total
    });

    this._seatStatusMap = claimUnlistedOccupiedSeats(
      buildSeatStatusMap(bookings, seatMap, showtimeId),
      this._occupiedSeatIds,
    );
    this._selectedShowtimeId = showtimeId;

    console.log("Seat status map built with", this._seatStatusMap.size, "entries");

    const hasSections = seatMap.sections && seatMap.sections.length > 0;

    return hasSections
      ? this.renderSectionedSeatMap(seatMap)
      : this.renderSimpleSeatMap(seatMap);
  },

  renderSimpleSeatMap(seatMap) {
    const rows = parseInt(seatMap.rows) || 0;
    const seatsPerRow = parseInt(seatMap.seatsPerRow || seatMap.seats) || 0;
    const totalSeats = rows * seatsPerRow;
    const defaultPrice = parseFloat(this._currentPerformance?.pricingSections?.[0]?.basePrice) || 0;

    console.log("renderSimpleSeatMap - seatMap:", seatMap);
    console.log("renderSimpleSeatMap - rows:", rows, "seatsPerRow:", seatsPerRow, "totalSeats:", totalSeats);

    if (totalSeats === 0) {
      return `
        <div class="text-center py-12">
          <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-red-50 mb-4">
            <i class="fas fa-exclamation-circle text-4xl text-red-400" aria-hidden="true"></i>
          </div>
          <p class="text-gray-700 font-semibold text-lg">Invalid seat map configuration</p>
          <p class="text-sm text-gray-500 mt-2 max-w-md mx-auto">The venue layout has no seats configured. Please update the venue settings.</p>
        </div>
      `;
    }

    const seatDetails = {};

    for (let row = 0; row < rows; row++) {
      const rowLetter = String.fromCharCode(65 + row);
      const sectionIndex = Math.floor(row / Math.max(1, Math.ceil(rows / 4)));

      for (let seat = 0; seat < seatsPerRow; seat++) {
        const seatNumber = seat + 1;
        const seatId = `${rowLetter}${seatNumber}`;

        const seatStatus = this._seatStatusMap.get(seatId.toLowerCase());

        if (seatStatus) {
          const isBlocked = seatStatus.status === "blocked";

          seatDetails[seatId] = {
            status: seatStatus.status,
            booking: seatStatus.booking,
            seatTicket: seatStatus.seatTicket,
            price: seatStatus.seatTicket?.price || defaultPrice,
            updatedAt: isBlocked ? this._currentPerformance?.updatedAt : undefined,
            sectionIndex: seatStatus.status === "available" ? sectionIndex : undefined,
          };
        } else {
          seatDetails[seatId] = {
            status: "available",
            price: defaultPrice,
            sectionIndex,
          };
        }
      }
    }

    let seatMapSVG = "";

    if (rows > 0 && seatsPerRow > 0) {
      try {
        seatMapSVG = SeatMap.generateStatic(
          rows,
          seatsPerRow,
          seatDetails,
          (seatDetail) => {
            if (!seatDetail) {return getSeatColor("available");}
            return getSeatColor(seatDetail.status || "available");
          }
        );
      } catch (error) {
        console.error("Error generating seat map:", error);
        return `
          <div class="text-center py-12">
            <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-red-50 mb-4">
              <i class="fas fa-exclamation-circle text-4xl text-red-400"></i>
            </div>
            <p class="text-gray-700 font-semibold text-lg">Error Generating Seat Map</p>
            <p class="text-sm text-gray-500 mt-2 max-w-md mx-auto">${error.message}</p>
          </div>
        `;
      }
    } else {
      return `
        <div class="text-center py-12">
          <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-yellow-50 mb-4">
            <i class="fas fa-exclamation-triangle text-4xl text-yellow-400"></i>
          </div>
          <p class="text-gray-700 font-semibold text-lg">Invalid Seat Map Data</p>
          <p class="text-sm text-gray-500 mt-2 max-w-md mx-auto">Rows: ${rows}, Seats per row: ${seatsPerRow}</p>
        </div>
      `;
    }

    const legend = this.renderSeatMapLegend();
    const statistics = this.calculateStatistics(seatDetails);
    const statisticsHtml = this.renderStatisticsPanel(statistics, false);

    setTimeout(() => {
      this.announceToScreenReader(`Seat map loaded. ${statistics.total} total seats, ${statistics.available} available, ${statistics.booked} booked, ${statistics.reserved} reserved, ${statistics.blocked} blocked. ${statistics.occupancyPercentage}% occupancy. Total revenue: $${statistics.revenue.toFixed(2)}.`);
    }, 500);

    return `
      <div class="seat-map-viewer space-y-4">
        ${statisticsHtml}

        <div class="seat-map-container bg-gradient-to-b from-white to-gray-50 rounded-xl p-6 border border-gray-200 shadow-inner overflow-auto" style="max-height: 1200px; min-height: 600px;" role="img" aria-label="Venue seat map showing ${rows} rows with ${seatsPerRow} seats per row">
          ${seatMapSVG}
        </div>

        ${legend}
      </div>
    `;
  },

  renderSectionedSeatMap(seatMap) {
    const venue = this._currentVenue;
    const layoutConfig = venue?.layout || {};
    const seatDetails = this.buildIndexedSeatDetails(seatMap);

    let seatMapSVG = "";

    try {
      console.log("renderSectionedSeatMap - layoutConfig:", layoutConfig);
      console.log("renderSectionedSeatMap - seatDetails count:", Object.keys(seatDetails).length);

      seatMapSVG = SeatMap.generateFromLayout(
        layoutConfig,
        seatDetails,
        this._selectedSeats,
        this._editMode
      );
    } catch (error) {
      console.error("Error generating sectioned seat map:", error);
      return `
        <div class="text-center py-12">
          <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-red-50 mb-4">
            <i class="fas fa-exclamation-circle text-4xl text-red-400"></i>
          </div>
          <p class="text-gray-700 font-semibold text-lg">Error Generating Seat Map</p>
          <p class="text-sm text-gray-500 mt-2 max-w-md mx-auto">${error.message}</p>
        </div>
      `;
    }

    const totalSeats = seatMap.total || 0;
    const sectionNames = [];
    if (layoutConfig.sections && Array.isArray(layoutConfig.sections)) {
      layoutConfig.sections.forEach(section => {
        sectionNames.push(section.name || "unnamed section");
      });
    }

    const legend = this.renderSeatMapLegend();
    const statistics = this.calculateStatistics(seatDetails);
    const statisticsHtml = this.renderStatisticsPanel(statistics, true);

    setTimeout(() => {
      this.announceToScreenReader(`Seat map loaded with ${layoutConfig.sections.length} sections. ${statistics.total} total seats, ${statistics.available} available, ${statistics.booked} booked, ${statistics.reserved} reserved, ${statistics.blocked} blocked. ${statistics.occupancyPercentage}% occupancy. Total revenue: $${statistics.revenue.toFixed(2)}.`);
    }, 500);

    return `
      <div class="seat-map-viewer space-y-4">
        ${statisticsHtml}

        <div class="seat-map-container bg-gradient-to-b from-white to-gray-50 rounded-xl p-6 border border-gray-200 shadow-inner overflow-auto" style="max-height: 1200px; min-height: 700px;" role="img" aria-label="Venue seat map with sections: ${sectionNames.join(", ")}">

          ${seatMapSVG}
        </div>

        ${legend}
      </div>
    `;
  },

  computeRowLabel(section, rowIndex) {
    const startRow = section.startRow || "A";
    const startCode = startRow.charCodeAt(startRow.length - 1) - 65;
    const totalIndex = startCode + rowIndex;

    if (totalIndex < 26) {
      return String.fromCharCode(65 + totalIndex);
    }

    const first = Math.floor(totalIndex / 26) - 1;
    const second = totalIndex % 26;
    return String.fromCharCode(65 + first) + String.fromCharCode(65 + second);
  },

  renderSeatMapLegend() {
    return `
      <div class="bg-gradient-to-r from-gray-50 to-gray-100 rounded-xl p-5 border border-gray-200" role="region" aria-labelledby="legend-heading">
        <div class="flex items-center gap-2 mb-3">
          <i class="fas fa-palette text-indigo-600" aria-hidden="true"></i>
          <h3 id="legend-heading" class="text-sm font-bold text-gray-800 uppercase tracking-wide">Seat Status Legend</h3>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3" role="list">
          <div class="flex items-center gap-3 px-4 py-3 bg-white rounded-lg shadow-sm border border-gray-200" role="listitem">
            <div class="w-6 h-6 rounded-md shadow-sm" style="background-color: rgb(16, 185, 129);" aria-label="Green color indicator"></div>
            <div>
              <div class="text-sm font-semibold text-gray-900">Available</div>
              <div class="text-xs text-gray-500">Ready to book</div>
            </div>
          </div>
          <div class="flex items-center gap-3 px-4 py-3 bg-white rounded-lg shadow-sm border border-gray-200" role="listitem">
            <div class="w-6 h-6 rounded-md shadow-sm" style="background-color: rgb(55, 65, 81);" aria-label="Dark gray color indicator"></div>
            <div>
              <div class="text-sm font-semibold text-gray-900">Booked</div>
              <div class="text-xs text-gray-500">Confirmed</div>
            </div>
          </div>
          <div class="flex items-center gap-3 px-4 py-3 bg-white rounded-lg shadow-sm border border-gray-200" role="listitem">
            <div class="w-6 h-6 rounded-md shadow-sm" style="background-color: rgb(245, 158, 11);" aria-label="Amber color indicator"></div>
            <div>
              <div class="text-sm font-semibold text-gray-900">Reserved</div>
              <div class="text-xs text-gray-500">On hold</div>
            </div>
          </div>
          <div class="flex items-center gap-3 px-4 py-3 bg-white rounded-lg shadow-sm border border-gray-200" role="listitem">
            <div class="w-6 h-6 rounded-md shadow-sm" style="background-color: rgb(239, 68, 68);" aria-label="Red color indicator"></div>
            <div>
              <div class="text-sm font-semibold text-gray-900">Blocked</div>
              <div class="text-xs text-gray-500">Unavailable</div>
            </div>
          </div>
        </div>
        <div class="mt-3 p-3 bg-indigo-50 border border-indigo-200 rounded-lg" role="note">
          <div class="flex items-start gap-2">
            <i class="fas fa-mouse-pointer text-indigo-600 mt-0.5" aria-hidden="true"></i>
            <p class="text-xs text-indigo-800">
              <span class="font-semibold">Hover over any seat</span> to view details. Booked seats show customer info and booking ID. Available seats show pricing and section information.
            </p>
          </div>
        </div>
      </div>
    `;
  },

  renderTicketTypesSection(ticketTypes) {
    if (!ticketTypes || ticketTypes.length === 0) {
      return `
        <div class="mt-8 pt-8 border-t border-gray-200">
          <div class="flex items-center gap-2 mb-4">
            <i class="fas fa-ticket-alt text-gray-400"></i>
            <h3 class="text-sm font-bold text-gray-700 uppercase tracking-wider">Ticket Types</h3>
          </div>
          <div class="bg-blue-50 border border-blue-200 rounded-xl p-5">
            <div class="flex items-start gap-3">
              <i class="fas fa-info-circle text-blue-600 text-lg mt-0.5"></i>
              <p class="text-sm text-blue-800">No ticket types configured. Pricing will be based on venue sections.</p>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="mt-8 pt-8 border-t border-gray-200">
        <div class="flex items-center justify-between mb-5">
          <div class="flex items-center gap-2">
            <i class="fas fa-ticket-alt text-gray-400"></i>
            <h3 class="text-sm font-bold text-gray-700 uppercase tracking-wider">Ticket Types</h3>
          </div>
          <span class="text-xs font-semibold text-gray-500 bg-gray-100 px-3 py-1.5 rounded-full">${ticketTypes.length} ${ticketTypes.length === 1 ? "Type" : "Types"}</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          ${ticketTypes
            .map(
              (tt) => `
            <div class="group relative bg-white rounded-xl p-6 border-2 border-gray-200 hover:border-indigo-300 hover:shadow-lg transition-all">
              <div class="flex flex-col h-full">
                <div class="mb-4">
                  <div class="font-bold text-gray-900 text-lg mb-2">${this.getSectionName(tt)}</div>
                  ${tt.tier ? this.renderTierBadge(tt.tier) : ""}
                </div>
                <div class="mt-auto">
                  <div class="flex items-baseline gap-1.5">
                    <span class="text-sm text-gray-500 font-medium">HKD</span>
                    <span class="text-3xl font-bold text-indigo-600">${this.formatNumber(tt.basePrice || tt.price, 0)}</span>
                  </div>
                </div>
              </div>
              <div class="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity">
                <i class="fas fa-arrow-right text-indigo-600"></i>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  },

  getSectionName(ticketType) {
    if (ticketType.section) {return ticketType.section;}
    if (ticketType.name) {return ticketType.name;}

    if (ticketType.tier) {
      const tierLabels = {
        vip: "VIP",
        premium: "Premium",
        standard: "Standard",
        economy: "Economy",
      };
      return tierLabels[ticketType.tier.toLowerCase()] || ticketType.tier;
    }

    return "General Admission";
  },

  renderTierBadge(tier) {
    const tierColors = {
      vip: "bg-yellow-100 text-yellow-800",
      premium: "bg-purple-100 text-purple-800",
      standard: "bg-green-100 text-green-800",
      economy: "bg-blue-100 text-blue-800",
    };

    const tierLabels = {
      vip: "VIP",
      premium: "Premium",
      standard: "Standard",
      economy: "Economy",
    };

    const color = tierColors[tier?.toLowerCase()] || tierColors.standard;
    const label = tierLabels[tier?.toLowerCase()] || tier || "Standard";

    return `<span class="text-xs px-2 py-1 rounded font-medium ${color}">${label}</span>`;
  },

  attachSeatClickHandlers(container) {
    const seatElements = container.querySelectorAll(".seat, .interactive-seat");

    seatElements.forEach(seatElement => {
      const fullId = seatElement.getAttribute("data-full-id") || seatElement.getAttribute("data-seat-id");
      const status = seatElement.getAttribute("data-status");

      if (!fullId) {
        return;
      }

      if (status === "booked" || status === "reserved") {
        seatElement.style.cursor = "not-allowed";
      } else {
        seatElement.style.cursor = "pointer";
      }

      seatElement.addEventListener("click", (e) => {
        e.stopPropagation();
        const currentStatus = seatElement.getAttribute("data-status");
        if (currentStatus !== "booked" && currentStatus !== "reserved") {
          this.toggleSeatSelection(fullId, seatElement);
        }
      });

      seatElement.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.showContextMenu(fullId, seatElement.getAttribute("data-status"), e);
      });
    });
  },

  toggleSeatSelection(fullId, seatElement) {
    const seatStatus = getSeatStatus(this._seatStatusMap, fullId);
    const status = seatStatus?.status || "available";

    if (status === "booked" || status === "reserved") {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 2000,
          position: { x: "right", y: "top" },
        });
        notyf.error("Cannot select booked or reserved seats");
      }
      return;
    }

    const index = this._selectedSeats.indexOf(fullId);

    if (index > -1) {
      this._selectedSeats.splice(index, 1);
      this.removeSeatHighlight(seatElement);
    } else {
      this._selectedSeats.push(fullId);
      this.addSeatHighlight(seatElement);
    }

    this.announceToScreenReader(`Seat ${fullId} ${index > -1 ? "deselected" : "selected"}. ${this._selectedSeats.length} seats selected.`);

    this.refreshSelectionToolbar();
  },

  addSeatHighlight(seatElement) {
    const rect = seatElement.querySelector("rect");
    if (rect) {
      rect.setAttribute("stroke", "#eab308");
      rect.setAttribute("stroke-width", "3");
      rect.style.filter = "drop-shadow(0 0 4px rgba(234, 179, 8, 0.5))";
    }
    seatElement.classList.add("selected");
  },

  removeSeatHighlight(seatElement) {
    const rect = seatElement.querySelector("rect");
    if (rect) {
      rect.removeAttribute("stroke");
      rect.removeAttribute("stroke-width");
      rect.style.filter = "";
    }
    seatElement.classList.remove("selected");
  },

  renderContextMenu(seatId, status, position) {
    const actions = [];

    if (status === "available") {
      actions.push({
        icon: "fa-ban",
        label: "Block Seat",
        action: "block",
        color: "text-red-600",
      });
    } else if (status === "blocked") {
      actions.push({
        icon: "fa-check-circle",
        label: "Make Available",
        action: "unblock",
        color: "text-green-600",
      });
    } else if (status === "booked" || status === "reserved") {
      actions.push({
        icon: "fa-info-circle",
        label: "View Booking Details",
        action: "view-booking",
        color: "text-blue-600",
      });
    }

    if (actions.length === 0) {
      return "";
    }

    return `
      <div
        id="seat-context-menu"
        class="fixed bg-white rounded-lg shadow-2xl border border-gray-200 py-2 z-[100] min-w-[200px]"
        style="left: ${position.x}px; top: ${position.y}px;"
        data-seat-id="${seatId}"
      >
        <div class="px-3 py-2 border-b border-gray-100">
          <div class="text-xs font-semibold text-gray-500 uppercase">Seat ${seatId.toUpperCase()}</div>
        </div>
        ${actions
          .map(
            (action) => `
          <button
            class="context-menu-item w-full px-3 py-2 text-left text-sm hover:bg-gray-50 transition-colors flex items-center gap-3"
            data-action="${action.action}"
          >
            <i class="fas ${action.icon} ${action.color}"></i>
            <span class="text-gray-700">${action.label}</span>
          </button>
        `
          )
          .join("")}
      </div>
    `;
  },

  positionContextMenu(event) {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const menuWidth = 200;
    const menuHeight = 150;

    let x = event.clientX;
    let y = event.clientY;

    if (x + menuWidth > viewportWidth) {
      x = viewportWidth - menuWidth - 10;
    }

    if (y + menuHeight > viewportHeight) {
      y = viewportHeight - menuHeight - 10;
    }

    if (x < 10) {
      x = 10;
    }

    if (y < 10) {
      y = 10;
    }

    return { x, y };
  },

  showContextMenu(seatId, status, event) {
    event.preventDefault();
    event.stopPropagation();

    this.closeContextMenu();

    const position = this.positionContextMenu(event);

    const menuHtml = this.renderContextMenu(seatId, status, position);

    if (!menuHtml) {
      return;
    }

    document.body.insertAdjacentHTML("beforeend", menuHtml);

    const menu = document.getElementById("seat-context-menu");
    if (!menu) {
      return;
    }

    this._contextMenu = menu;

    const menuItems = menu.querySelectorAll(".context-menu-item");
    menuItems.forEach((item) => {
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        const action = item.getAttribute("data-action");
        this.handleContextMenuAction(action, seatId, status);
        this.closeContextMenu();
      });
    });

    const closeOnOutsideClick = (e) => {
      if (menu && !menu.contains(e.target)) {
        this.closeContextMenu();
        document.removeEventListener("click", closeOnOutsideClick);
      }
    };

    setTimeout(() => {
      document.addEventListener("click", closeOnOutsideClick);
    }, 0);

    const closeOnEscape = (e) => {
      if (e.key === "Escape") {
        this.closeContextMenu();
        document.removeEventListener("keydown", closeOnEscape);
      }
    };

    document.addEventListener("keydown", closeOnEscape);

    menu.addEventListener("keydown", (e) => {
      const items = Array.from(menu.querySelectorAll(".context-menu-item"));
      const currentIndex = items.indexOf(document.activeElement);

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextIndex = (currentIndex + 1) % items.length;
        items[nextIndex]?.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prevIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
        items[prevIndex]?.focus();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (document.activeElement && items.includes(document.activeElement)) {
          document.activeElement.click();
        }
      }
    });

    if (menuItems.length > 0) {
      menuItems[0].focus();
    }

    this.announceToScreenReader(`Context menu opened for seat ${seatId}. ${menuItems.length} actions available.`);
  },

  closeContextMenu() {
    if (this._contextMenu) {
      this._contextMenu.remove();
      this._contextMenu = null;
    }

    const existingMenu = document.getElementById("seat-context-menu");
    if (existingMenu) {
      existingMenu.remove();
    }
  },

  async handleContextMenuAction(action, seatId, status) {
    switch (action) {
      case "block":
        await this.updateSeatStatus([seatId], "blocked");
        break;

      case "unblock":
        await this.updateSeatStatus([seatId], "available");
        break;

      case "view-booking":
        await this.viewBookingDetails(seatId);
        break;

      default:
        console.warn(`Unknown context menu action: ${action}`);
    }
  },

  async viewBookingDetails(seatId) {
    const seatStatus = getSeatStatus(this._seatStatusMap, seatId);

    if (!seatStatus || !seatStatus.booking) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        notyf.error("No booking information available for this seat");
      }
      return;
    }

    const booking = seatStatus.booking;
    const seatTicket = seatStatus.seatTicket;

    const Swal = (await import("sweetalert2")).default;

    await Swal.fire({
      titleText: `Booking Details - Seat ${seatId.toUpperCase()}`,
      html: `
        <div class="text-left space-y-4">
          <div class="bg-indigo-50 border border-indigo-200 rounded-lg p-4">
            <div class="grid grid-cols-2 gap-3 text-sm">
              <div>
                <div class="text-xs text-gray-500 font-semibold uppercase mb-1">Booking Reference</div>
                <div class="font-bold text-gray-900">${escapeHtml(booking.bookingReference || "N/A")}</div>
              </div>
              <div>
                <div class="text-xs text-gray-500 font-semibold uppercase mb-1">Status</div>
                <div class="font-bold text-gray-900 capitalize">${escapeHtml(booking.status || "N/A")}</div>
              </div>
            </div>
          </div>

          <div class="bg-gray-50 border border-gray-200 rounded-lg p-4">
            <div class="text-xs text-gray-500 font-semibold uppercase mb-2">Customer Information</div>
            <div class="space-y-2 text-sm">
              <div class="flex items-center gap-2">
                <i class="fas fa-user text-gray-400"></i>
                <span class="text-gray-900">${escapeHtml(booking.customerName || booking.user?.name || "N/A")}</span>
              </div>
              <div class="flex items-center gap-2">
                <i class="fas fa-envelope text-gray-400"></i>
                <span class="text-gray-900">${escapeHtml(booking.customerEmail || booking.user?.email || "N/A")}</span>
              </div>
            </div>
          </div>

          <div class="bg-green-50 border border-green-200 rounded-lg p-4">
            <div class="text-xs text-gray-500 font-semibold uppercase mb-2">Ticket Information</div>
            <div class="space-y-2 text-sm">
              <div class="flex justify-between">
                <span class="text-gray-600">Ticket Type:</span>
                <span class="font-semibold text-gray-900">${escapeHtml(seatTicket?.ticketType || "Standard")}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-gray-600">Price:</span>
                <span class="font-bold text-green-700">HKD ${escapeHtml(seatTicket?.price || 0)}</span>
              </div>
            </div>
          </div>

          ${booking.bookingDate ? `
            <div class="text-xs text-gray-500 text-center pt-2 border-t border-gray-200">
              Booked on ${dayjs(booking.bookingDate).format("MMM D, YYYY [at] h:mm A")}
            </div>
          ` : ""}
        </div>
      `,
      icon: "info",
      confirmButtonText: "Close",
      confirmButtonColor: "#4f46e5",
      customClass: {
        popup: "rounded-xl shadow-2xl",
        confirmButton: "rounded-lg px-6 py-3 font-semibold"
      }
    });
  },

  startBookingPolling() {
    if (this._pollingInterval) {
      clearInterval(this._pollingInterval);
    }

    let requestPending = false;
    const pollingInterval = setInterval(async () => {
      const performance = this._currentPerformance;
      const showtimeId = this._selectedShowtimeId;
      if (requestPending || !hasShowtimeId(showtimeId) || !performance?.id) {
        return;
      }
      const isCurrent = () => this._pollingInterval === pollingInterval &&
        this._currentPerformance === performance &&
        String(this._selectedShowtimeId) === String(showtimeId);

      requestPending = true;
      try {
        const [bookings, availability] = await Promise.all([
          bookingService.fetchBookingsByPerformance(
            performance.id,
            { maxRetries: 1, retryDelay: 500 }
          ),
          performanceService.getAvailability(performance.id, showtimeId),
        ]);
        if (!isCurrent()) {return;}
        const occupiedSeatIds = availability?.availability?.occupiedSeatIds;
        if (!Array.isArray(occupiedSeatIds)) {
          throw new Error("Availability response did not include occupied seats");
        }
        const normalizedOccupiedSeatIds = normalizeOccupiedSeatIds(occupiedSeatIds);
        const occupancyChanged = !isEqual(this._occupiedSeatIds, normalizedOccupiedSeatIds);

        if (this.detectBookingChanges(bookings) || occupancyChanged) {
          this._bookingsData = bookings;
          this._occupiedSeatIds = normalizedOccupiedSeatIds;
          if (this._occupiedByShowtime instanceof Map) {
            this._occupiedByShowtime.set(String(showtimeId), normalizedOccupiedSeatIds);
          }
          this._seatStatusMap = claimUnlistedOccupiedSeats(
            buildSeatStatusMap(bookings, performance.seatMap, showtimeId),
            normalizedOccupiedSeatIds,
          );
          this.updateAffectedSeats();
          this.updateShowtimeStats();
        }
      } catch (error) {
        if (isCurrent()) {console.error("Polling error:", error);}
      } finally {
        requestPending = false;
      }
    }, 30000);
    this._pollingInterval = pollingInterval;
  },

  detectBookingChanges(newBookings) {
    if (!this._bookingsData || this._bookingsData.length !== newBookings.length) {return true;}
    const previousById = new Map(this._bookingsData.map(booking => [booking.id, booking]));
    return newBookings.some(booking => !isEqual(previousById.get(booking.id), booking));
  },

  updateAffectedSeats() {
    const container = document.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    const seatElements = container.querySelectorAll(".seat, .interactive-seat");

    seatElements.forEach((seatElement) => {
      const fullId = seatElement.getAttribute("data-full-id") || seatElement.getAttribute("data-seat-id");
      const currentStatus = seatElement.getAttribute("data-status");
      const newStatus = getSeatStatus(this._seatStatusMap, fullId)?.status || "available";

      seatElement.style.cursor = newStatus === "booked" || newStatus === "reserved" ? "not-allowed" : "pointer";
      seatElement.setAttribute("data-status", newStatus);
      if (currentStatus !== newStatus) {
        const newColor = getSeatColor(newStatus);
        const rect = seatElement.querySelector("rect");
        if (rect) {
          rect.setAttribute("fill", newColor);

          seatElement.classList.add("seat-updated");
          setTimeout(() => {
            seatElement.classList.remove("seat-updated");
          }, 1000);
        }
      }
    });

    if (this._seatFilter) {
      this.reapplySeatFilter();
    }

    this.attachSeatMapTooltip(container);
    this.updateStatisticsPanel();
  },

  updateStatisticsPanel() {
    const statisticsPanel = document.getElementById("statistics-panel");
    if (!statisticsPanel) {
      console.log("Statistics panel not found in DOM");
      return;
    }

    const performance = this._currentPerformance;
    if (!performance || !performance.seatMap) {
      console.log("No performance or seat map");
      return;
    }

    if (!this._seatStatusMap) {
      console.log("No seat status map");
      return;
    }

    const seatMap = performance.seatMap;
    const seatDetails = {};

    if (seatMap.indexMap && typeof seatMap.indexMap === "object") {
      Object.entries(seatMap.indexMap).forEach(([fullId, seatData]) => {
        const seatStatus = getSeatStatus(this._seatStatusMap, fullId);
        seatDetails[fullId] = {
          status: seatStatus?.status || "available",
          section: seatData.sectionName || seatData.section || "Main",
          booking: seatStatus?.booking,
          seatTicket: seatStatus?.seatTicket,
        };
      });
    } else {
      this._seatStatusMap.forEach((seatStatus, seatId) => {
        seatDetails[seatId] = {
          status: seatStatus.status || "available",
          section: "Main",
          booking: seatStatus.booking,
          seatTicket: seatStatus.seatTicket,
        };
      });
    }

    console.log("Updating statistics with", Object.keys(seatDetails).length, "seats");

    const statistics = this.calculateStatistics(seatDetails);
    const hasSections = seatMap.sections && Array.isArray(seatMap.sections) && seatMap.sections.length > 0;

    console.log("Statistics calculated:", statistics);
    console.log("Has sections:", hasSections);

    const newStatisticsHtml = this.renderStatisticsPanel(statistics, hasSections);

    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = newStatisticsHtml;
    const newPanel = tempDiv.firstElementChild;

    if (newPanel) {
      statisticsPanel.replaceWith(newPanel);
      console.log("Statistics panel updated successfully");
    } else {
      console.log("Failed to create new panel element");
    }
  },

  cleanup() {
    this.cleanupSeatMapView();
    if (this._pollingInterval) {
      clearInterval(this._pollingInterval);
      this._pollingInterval = null;
    }

    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }

    if (this._hoverDebounceTimer) {
      clearTimeout(this._hoverDebounceTimer);
      this._hoverDebounceTimer = null;
    }



    this.closeContextMenu();

    if (this._keyboardHandler) {
      document.removeEventListener("keydown", this._keyboardHandler);
      this._keyboardHandler = null;
    }

    this._currentPerformance = null;
    this._currentVenue = null;
    this._currentShowtimes = null;
    this._currentTicketTypes = null;
    this._bookingsData = null;
    this._bookingsLoaded = false;
    this._bookingsLoading = false;
    this._bookingsError = null;
    this._selectedShowtimeId = null;
    this._seatStatusMap = null;
    this._occupiedSeatIds = null;
    this._editMode = true;
    this._selectedSeats = [];
    this._contextMenu = null;
    this._undoStack = [];
    this._redoStack = [];
  },
};
