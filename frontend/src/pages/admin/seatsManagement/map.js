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
    this.releaseMainMap();
    const container = document.getElementById("seatMapContainer");
    const showtime = this.selectedShowtime;
    if (!container || !showtime) {return;}
    const performance = this.selectedPerformance;
    const venueLayout = performance?.venue?.layout;
    const statusMap = this.seatStatusMap || new Map();
    const seatDetails = venueLayout?.sections?.length
      ? this.renderSectionedSeatMap(container, showtime, performance, venueLayout, statusMap)
      : this.renderSimpleSeatMap(container, showtime);
    this.updateLegend();

    if (container.isConnected && container.querySelector("svg")) {
      this.mainViewTooltip = new SeatMapTooltip("seat-tooltip-main");
      this.mainViewTooltip.attach(container, statusMap, seatDetails);
      this.panzoomInstance = initSeatMapPanzoom(container);
    }
  },

  releaseMainMap() {
    const panzoom = this.panzoomInstance;
    const tooltip = this.mainViewTooltip;
    this.panzoomInstance = null;
    this.mainViewTooltip = null;
    try {
      panzoom?.dispose();
    } finally {
      tooltip?.destroy();
    }
  },

  renderSectionedSeatMap(container, showtime, performance, venueLayout, statusMap) {
    const seatMap = performance?.seatMap;
    const pricingSections = performance?.pricingSections || [];
    const seatDetails = buildSeatDetails(seatMap, statusMap, pricingSections);

    if (showtime.seatDetails) {
      Object.entries(showtime.seatDetails).forEach(([seatId, detail]) => {
        if (seatDetails[seatId]) {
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

    container.innerHTML = seatMapHTML;
    return seatDetails;
  },

  renderSimpleSeatMap(container, showtime) {
    const layout = showtime.seatLayout || { rows: 5, seatsPerRow: 8 };
    showtime.seatDetails ??= this.initializeSeatDetails(layout.rows, layout.seatsPerRow);
    const seatDetails = showtime.seatDetails;
    container.innerHTML = this.generateSeatMapSVG(layout.rows, layout.seatsPerRow, seatDetails);
    return seatDetails;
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
