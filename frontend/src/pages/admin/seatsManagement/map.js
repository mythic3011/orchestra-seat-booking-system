import { SeatMap } from "@components/SeatMap.js";
import { getSeatColor, buildSeatDetails } from "@utils/seatStatusCalculator.js";
import { getSeatStatusColor, getSectionColor } from "@utils/colors.js";
import { initializeSeatDetails } from "@utils/booking/seatUtils.js";
import { initSeatMapPanzoom } from "@utils/panzoomSeatMap.js";
import { SeatMapTooltip } from "@utils/ui/seatMapTooltip.js";

export const seatMapViewMethods = {
  getSectionColor(index) {
    const colors = [
      "#a855f7",
      "#3b82f6",
      "#ec4899",
      "#f59e0b",
      "#10b981",
      "#6366f1",
      "#f97316",
      "#14b8a6",
    ];
    return colors[index % colors.length];
  },

  renderSeatMap() {
    const showtime = this.selectedShowtime;
    const performance = this.selectedPerformance;
    const venue = performance?.venue;
    const venueLayout = venue?.layout;

    if (venueLayout?.sections && venueLayout.sections.length > 0) {
      this.renderSectionedSeatMap(showtime, performance, venueLayout);
    } else {
      this.renderSimpleSeatMap(showtime, performance);
    }

    this.updateLegend();

    setTimeout(() => {
      if (this.panzoomInstance) {
        this.panzoomInstance.dispose();
      }
      this.panzoomInstance = initSeatMapPanzoom("#seatMapContainer");
    }, 100);
  },

  renderSectionedSeatMap(showtime, performance, venueLayout) {
    if (!venueLayout?.sections || venueLayout.sections.length === 0) {
      $("#seatMapContainer").html(`
        <div class="text-center py-12">
          <i class="fas fa-exclamation-triangle text-yellow-500 text-4xl mb-4"></i>
          <p class="text-gray-700 font-semibold mb-2">Seat Map Configuration Not Available</p>
          <p class="text-sm text-gray-500">This venue does not have a seat layout configured.</p>
        </div>
      `);
      return;
    }

    const seatMap = performance?.seatMap;
    const pricingSections = performance?.pricingSections || [];
    const statusMap = this.seatStatusMap || new Map();

    const seatDetails = buildSeatDetails(seatMap, statusMap, pricingSections);

    if (showtime.seatDetails) {
      Object.entries(showtime.seatDetails).forEach(([seatId, detail]) => {
        if (seatDetails[seatId]) {
          seatDetails[seatId].status = detail.status || seatDetails[seatId].status;
          if (detail.sectionIndex !== undefined) {
            seatDetails[seatId].sectionIndex = detail.sectionIndex;
          }
        }
      });
    }

    let seatMapHTML = "";
    try {
      seatMapHTML = SeatMap.generateFromLayout(
        venueLayout,
        seatDetails,
        [],
        false
      );
    } catch (error) {
      console.error("Error generating sectioned seat map:", error);
      seatMapHTML = `
        <div class="text-center py-12">
          <i class="fas fa-exclamation-triangle text-red-500 text-4xl mb-4"></i>
          <p class="text-red-600 font-semibold mb-2">Error Generating Seat Map</p>
          <p class="text-sm text-gray-600">${error.message}</p>
        </div>
      `;
    }

    $("#seatMapContainer").html(seatMapHTML);

    setTimeout(() => {
      const container = document.getElementById("seatMapContainer");
      if (container) {
        if (!this.mainViewTooltip) {
          this.mainViewTooltip = new SeatMapTooltip("seat-tooltip-main");
        }
        this.mainViewTooltip.attach(container, statusMap, seatDetails);
      }
    }, 50);
  },

  renderSimpleSeatMap(showtime, _performance) {
    const layout = showtime.seatLayout || { rows: 5, seatsPerRow: 8 };

    if (!showtime.seatDetails) {
      showtime.seatDetails = this.initializeSeatDetails(
        layout.rows,
        layout.seatsPerRow
      );
    }

    const seatMapHTML = this.generateSeatMapSVG(
      layout.rows,
      layout.seatsPerRow,
      showtime.seatDetails
    );
    $("#seatMapContainer").html(seatMapHTML);

    setTimeout(() => {
      const container = document.getElementById("seatMapContainer");
      if (container) {
        const statusMap = this.seatStatusMap || new Map();
        const seatDetails = showtime.seatDetails || {};
        if (!this.mainViewTooltip) {
          this.mainViewTooltip = new SeatMapTooltip("seat-tooltip-main");
        }
        this.mainViewTooltip.attach(container, statusMap, seatDetails);
      }
    }, 50);
  },

  getSeatColorForDetail(seatDetail) {
    // Use the existing color utility functions for consistency
    if (!seatDetail) {
      return getSeatStatusColor("available");
    }

    // If seat has a section assignment, use section color
    if (seatDetail.sectionIndex !== undefined) {
      return getSectionColor(seatDetail.sectionIndex);
    }

    // Otherwise use status color
    return getSeatColor(seatDetail.status || "available");
  },

  updateLegend() {
    const performance = this.selectedPerformance;
    const venue = performance?.venue;
    const venueLayout = venue?.layout;

    let sections = [];
    if (venueLayout?.sections && venueLayout.sections.length > 0) {
      sections = venueLayout.sections.map((section, index) => ({
        sectionName: section.name || `Section ${index + 1}`,
        tier: section.tier || "",
      }));
    } else {
      sections = performance?.pricingSections || [];
    }

    const legendHTML = SeatMap.createLegend(sections, true);

    $("#legendContainer").html(legendHTML);
  },

  generateSeatMapSVG(rows, seats, seatDetails) {
    const getSeatColorFn = (seatDetail) => this.getSeatColorForDetail(seatDetail);

    return SeatMap.generateStatic(rows, seats, seatDetails, getSeatColorFn);
  },

  generateInteractiveSeatMap(rows, seats, seatDetails, selectedSeats) {
    const performance = this.selectedPerformance;
    const venue = performance?.venue;
    const venueLayout = venue?.layout;

    if (venueLayout?.sections && venueLayout.sections.length > 0) {
      return this.generateInteractiveSectionedSeatMap(seatDetails, selectedSeats, venueLayout);
    }

    const getSeatColorFn = (seatDetail) => this.getSeatColorForDetail(seatDetail);
    return SeatMap.generateInteractive(rows, seats, seatDetails, selectedSeats, getSeatColorFn);
  },

  generateInteractiveSectionedSeatMap(seatDetails, selectedSeats, venueLayout) {
    try {
      return SeatMap.generateFromLayout(
        venueLayout,
        seatDetails,
        selectedSeats,
        true
      );
    } catch (error) {
      console.error("Error generating interactive sectioned seat map:", error);
      return `
        <div class="text-center py-12">
          <i class="fas fa-exclamation-triangle text-red-500 text-4xl mb-4"></i>
          <p class="text-red-600">Error generating seat map: ${error.message}</p>
        </div>
      `;
    }
  },

  initializeSeatDetails(rows, seatsPerRow) {
    return initializeSeatDetails(rows, seatsPerRow);
  },
};
