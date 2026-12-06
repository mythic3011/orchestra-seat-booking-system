import { SeatMap } from "../../SeatMap.js";
import { buildSeatStatusMap, getSeatColor } from "@utils/seatStatusCalculator.js";
import { generateFullId } from "@utils/seatIdHelper.js";

export const detailsSeatMapMethods = {
  renderSeatMapViewer(showtimeId, bookings) {
    const performance = this._currentPerformance;

    // Check if performance has seat map configuration
    if (!performance || !performance.seatMap) {
      return `
        <div class="text-center py-8">
          <i class="fas fa-exclamation-circle text-4xl text-gray-400 mb-4"></i>
          <p class="text-gray-600 font-medium">Seat map not configured for this performance</p>
          <p class="text-sm text-gray-500 mt-2">Please configure the venue layout in the performance settings.</p>
        </div>
      `;
    }

    const seatMap = performance.seatMap;

    // Build seat status map from bookings
    this._seatStatusMap = buildSeatStatusMap(bookings, seatMap);
    this._selectedShowtimeId = showtimeId;

    // Check if using sections layout or simple layout
    const hasSections = seatMap.sections && seatMap.sections.length > 0;

    const html = hasSections
      ? this.renderSectionedSeatMap(seatMap)
      : this.renderSimpleSeatMap(seatMap);

    // Schedule tooltip handler attachment after DOM update
    setTimeout(() => {
      const container = document.querySelector(".seat-map-container");
      if (container) {
        this.attachSeatTooltipHandlers(container);
      }
    }, 0);

    return html;
  },

  renderSimpleSeatMap(seatMap) {
    // Extract layout configuration
    const rows = seatMap.rows || 0;
    const seatsPerRow = seatMap.seats || 0;
    const totalSeats = rows * seatsPerRow;

    if (totalSeats === 0) {
      return `
        <div class="text-center py-8">
          <i class="fas fa-exclamation-circle text-4xl text-gray-400 mb-4"></i>
          <p class="text-gray-600 font-medium">Invalid seat map configuration</p>
          <p class="text-sm text-gray-500 mt-2">The venue layout has no seats configured.</p>
        </div>
      `;
    }

    // Build seat details object with booking status
    // The seat map generator uses format like "A1", "A2", "B1", etc.
    const seatDetails = {};

    for (let row = 0; row < rows; row++) {
      const rowLetter = String.fromCharCode(65 + row); // A, B, C, etc.

      for (let seat = 0; seat < seatsPerRow; seat++) {
        const seatNumber = seat + 1;
        const seatId = `${rowLetter}${seatNumber}`; // e.g., "A1", "A2", "B1"

        // Check if this seat has a booking
        const seatStatus = this._seatStatusMap.get(seatId);

        if (seatStatus) {
          seatDetails[seatId] = {
            status: seatStatus.status,
            booking: seatStatus.booking,
            seatTicket: seatStatus.seatTicket,
          };
        } else {
          seatDetails[seatId] = {
            status: "available",
          };
        }
      }
    }

    // Generate seat map SVG using static rendering
    const seatMapSVG = SeatMap.generateStatic(
      rows,
      seatsPerRow,
      seatDetails,
      (seatDetail) => {
        if (!seatDetail) {return getSeatColor("available");}
        return getSeatColor(seatDetail.status || "available");
      }
    );

    // Create legend
    const legend = this.renderSeatMapLegend();

    // Calculate statistics
    const bookedCount = Array.from(this._seatStatusMap.values()).filter(
      s => s.status === "booked" || s.status === "reserved"
    ).length;
    const availableCount = totalSeats - bookedCount;
    const occupancyPercentage = totalSeats > 0
      ? Math.round((bookedCount / totalSeats) * 100)
      : 0;

    return `
      <div class="seat-map-viewer">
        <!-- Statistics Bar -->
        <div class="bg-gray-50 rounded-lg p-4 mb-4">
          <div class="flex items-center justify-between text-sm">
            <div class="flex items-center gap-4">
              <div>
                <i class="fas fa-chair mr-1 text-gray-600"></i>
                <span class="font-medium">Total:</span> ${totalSeats}
              </div>
              <div>
                <i class="fas fa-check-circle mr-1 text-green-600"></i>
                <span class="font-medium">Available:</span> ${availableCount}
              </div>
              <div>
                <i class="fas fa-ticket-alt mr-1 text-gray-700"></i>
                <span class="font-medium">Booked:</span> ${bookedCount}
              </div>
            </div>
            <div class="text-right">
              <span class="text-xs text-gray-500">Occupancy</span>
              <div class="font-semibold ${occupancyPercentage > 80 ? "text-red-600" : "text-gray-900"}">
                ${occupancyPercentage}%
              </div>
            </div>
          </div>
        </div>

        <!-- Seat Map -->
        <div class="seat-map-container bg-white rounded-lg p-4 mb-4 overflow-auto" style="max-height: 400px;">
          ${seatMapSVG}
        </div>

        <!-- Legend -->
        ${legend}
      </div>
    `;
  },

  renderSectionedSeatMap(seatMap) {
    // For sectioned layouts, use the layout-based generator
    const layoutConfig = seatMap;

    // Build seat details with booking status
    const seatDetails = {};

    // Process each section
    if (layoutConfig.sections) {
      layoutConfig.sections.forEach((section, sectionIndex) => {
        const sectionName = section.name || `section-${sectionIndex}`;

        for (let rowIndex = 0; rowIndex < section.rows; rowIndex++) {
          const rowLabel = this.computeRowLabel(section, rowIndex);

          for (let seatIndex = 0; seatIndex < section.seatsPerRow; seatIndex++) {
            const seatNumber = seatIndex + 1;
            const seatId = `${rowLabel}${seatNumber}`;
            const fullId = generateFullId(sectionName, rowLabel, seatNumber);

            // Check both formats for booking status
            const seatStatus = this._seatStatusMap.get(fullId) || this._seatStatusMap.get(seatId);

            if (seatStatus) {
              seatDetails[fullId] = {
                status: seatStatus.status,
                booking: seatStatus.booking,
                seatTicket: seatStatus.seatTicket,
              };
            } else {
              seatDetails[fullId] = {
                status: "available",
              };
            }
          }
        }
      });
    }

    // Generate seat map using layout generator
    const seatMapSVG = SeatMap.generateFromLayout(
      layoutConfig,
      seatDetails,
      [], // no selected seats
      false // not interactive
    );

    // Calculate total seats
    let totalSeats = 0;
    layoutConfig.sections.forEach(section => {
      totalSeats += section.rows * section.seatsPerRow;
    });

    // Calculate statistics
    const bookedCount = Array.from(this._seatStatusMap.values()).filter(
      s => s.status === "booked" || s.status === "reserved"
    ).length;
    const availableCount = totalSeats - bookedCount;
    const occupancyPercentage = totalSeats > 0
      ? Math.round((bookedCount / totalSeats) * 100)
      : 0;

    // Create legend
    const legend = this.renderSeatMapLegend();

    return `
      <div class="seat-map-viewer">
        <!-- Statistics Bar -->
        <div class="bg-gray-50 rounded-lg p-4 mb-4">
          <div class="flex items-center justify-between text-sm">
            <div class="flex items-center gap-4">
              <div>
                <i class="fas fa-chair mr-1 text-gray-600"></i>
                <span class="font-medium">Total:</span> ${totalSeats}
              </div>
              <div>
                <i class="fas fa-check-circle mr-1 text-green-600"></i>
                <span class="font-medium">Available:</span> ${availableCount}
              </div>
              <div>
                <i class="fas fa-ticket-alt mr-1 text-gray-700"></i>
                <span class="font-medium">Booked:</span> ${bookedCount}
              </div>
            </div>
            <div class="text-right">
              <span class="text-xs text-gray-500">Occupancy</span>
              <div class="font-semibold ${occupancyPercentage > 80 ? "text-red-600" : "text-gray-900"}">
                ${occupancyPercentage}%
              </div>
            </div>
          </div>
        </div>

        <!-- Seat Map -->
        <div class="seat-map-container bg-white rounded-lg p-4 mb-4 overflow-auto" style="max-height: 500px;">
          ${seatMapSVG}
        </div>

        <!-- Legend -->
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
      <div class="bg-gray-50 rounded-lg p-4">
        <div class="flex flex-wrap gap-4 justify-center text-sm">
          <div class="flex items-center gap-2">
            <div class="w-4 h-4 rounded" style="background-color: rgb(16, 185, 129);"></div>
            <span class="text-gray-700">Available</span>
          </div>
          <div class="flex items-center gap-2">
            <div class="w-4 h-4 rounded" style="background-color: rgb(55, 65, 81);"></div>
            <span class="text-gray-700">Booked</span>
          </div>
          <div class="flex items-center gap-2">
            <div class="w-4 h-4 rounded" style="background-color: rgb(245, 158, 11);"></div>
            <span class="text-gray-700">Reserved</span>
          </div>
          <div class="flex items-center gap-2">
            <div class="w-4 h-4 rounded" style="background-color: rgb(239, 68, 68);"></div>
            <span class="text-gray-700">Blocked</span>
          </div>
        </div>
      </div>
    `;
  },

};
