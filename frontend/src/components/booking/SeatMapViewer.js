import { SeatMap } from "@components/booking/SeatMap.js";
import { buildSeatStatusMap, buildSeatDetails, claimUnlistedOccupiedSeats, getSeatStatus } from "@utils/seatStatusCalculator.js";
import { initSeatMapPanzoom } from "@utils/panzoomSeatMap.js";
import { SeatMapTooltip } from "@utils/ui/seatMapTooltip.js";
import { escapeHtml } from "@utils/utils.js";

let nextViewerId = 0;

export class SeatMapViewer {
  constructor(options = {}) {
    this.containerId = options.containerId || "seat-map-container";
    this.performance = options.performance || null;
    this.bookings = options.bookings || [];
    this.showtimeId = options.showtimeId ?? null;
    this.occupiedSeatIds = options.occupiedSeatIds ?? null;
    this.userRole = options.userRole || "user";
    this.interactive = options.interactive !== false;
    this.enablePanzoom = options.enablePanzoom !== false;
    this.enableTooltip = options.enableTooltip !== false;
    this.onSeatClick = options.onSeatClick || null;
    this.onSeatHover = options.onSeatHover || null;

    this.seatStatusMap = null;
    this.seatDetails = null;
    this.panzoomInstance = null;
    this.tooltipInstance = null;
    this.tooltipId = `seat-map-viewer-tooltip-${++nextViewerId}`;
    this.panzoomTimer = null;
    this.seatListenerController = null;
    this.selectedSeats = [];
  }

  async render() {
    this.disposeFeatures();
    this.seatStatusMap = null;
    this.seatDetails = null;
    const container = document.getElementById(this.containerId);
    if (!container) {
      console.error(`Container with id "${this.containerId}" not found`);
      return;
    }

    if (!this.performance || !this.performance.seatMap) {
      container.innerHTML = this.renderError("No seat map available");
      return;
    }

    const seatMap = this.performance.seatMap;

    this.seatStatusMap = claimUnlistedOccupiedSeats(
      buildSeatStatusMap(this.bookings, seatMap, this.showtimeId),
      this.occupiedSeatIds,
    );

    this.seatDetails = buildSeatDetails(
      seatMap,
      this.seatStatusMap,
      this.performance.pricingSections || []
    );

    const hasSections = seatMap.sections && seatMap.sections.length > 0;

    let seatMapHTML;
    if (hasSections) {
      seatMapHTML = SeatMap.generateFromLayout(
        seatMap,
        this.seatDetails,
        this.selectedSeats,
        this.interactive
      );
    } else {
      const rows = parseInt(seatMap.rows) || 0;
      const seatsPerRow = parseInt(seatMap.seatsPerRow || seatMap.seats) || 0;

      if (rows === 0 || seatsPerRow === 0) {
        container.innerHTML = this.renderError("Invalid seat map configuration");
        return;
      }

      const indexedDetails = new Map(Object.entries(this.seatDetails)
        .map(([id, detail]) => [id.trim().toLowerCase(), detail]));
      const simpleDetails = SeatMap.initializeSeatDetails(rows, seatsPerRow);
      for (const [id, detail] of Object.entries(simpleDetails)) {
        simpleDetails[id] = {
          ...detail,
          ...indexedDetails.get(id.toLowerCase()),
          ...getSeatStatus(this.seatStatusMap, id),
        };
      }
      this.seatDetails = simpleDetails;

      seatMapHTML = SeatMap.generateWithDetails(
        rows,
        seatsPerRow,
        this.seatDetails,
        seatMap.sections || [],
        this.selectedSeats,
        this.interactive
      );
    }

    container.innerHTML = `
      <div class="seat-map-wrapper">
        <div class="seat-map-container" style="overflow: hidden; position: relative;">
          ${seatMapHTML}
        </div>
      </div>
    `;

    await this.initializeFeatures();
  }

  async initializeFeatures() {
    const container = document.getElementById(this.containerId)?.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    if (this.enableTooltip) {
      this.initializeTooltip(container);
    }

    if (this.enablePanzoom) {
      this.initializePanzoom(container);
    }

    if (this.interactive && (this.onSeatClick || this.onSeatHover)) {
      this.attachSeatClickHandlers(container);
    }
  }

  initializeTooltip(container) {
    if (this.tooltipInstance) {
      this.tooltipInstance.destroy();
    }

    this.tooltipInstance = new SeatMapTooltip(this.tooltipId);

    this.tooltipInstance.attach(
      container,
      this.seatStatusMap,
      this.seatDetails
    );
  }

  initializePanzoom(container) {
    clearTimeout(this.panzoomTimer);
    if (this.panzoomInstance) {
      this.panzoomInstance.dispose();
      this.panzoomInstance = null;
    }
    const root = document.getElementById(this.containerId);
    const performance = this.performance;
    this.panzoomTimer = setTimeout(() => {
      this.panzoomTimer = null;
      if (this.performance !== performance || !container.isConnected || !root?.contains(container)) {return;}
      this.panzoomInstance = initSeatMapPanzoom(container);
    }, 100);
  }

  attachSeatClickHandlers(container) {
    this.seatListenerController?.abort();
    const Controller = container.ownerDocument.defaultView.AbortController;
    this.seatListenerController = new Controller();
    const options = { signal: this.seatListenerController.signal };
    const seatElements = container.querySelectorAll(".seat, .interactive-seat");

    seatElements.forEach(seatElement => {
      const fullId = seatElement.getAttribute("data-full-id") || seatElement.getAttribute("data-seat-id");
      if (!fullId) {return;}
      const getDetail = () => ({
        seatId: fullId,
        status: getSeatStatus(this.seatStatusMap, fullId)?.status || seatElement.getAttribute("data-status") || "available",
        element: seatElement,
        seatDetail: this.seatDetails?.[fullId],
      });
      if (this.onSeatClick) {
        seatElement.addEventListener("click", e => {
          e.stopPropagation();
          this.onSeatClick(getDetail());
        }, options);
      }
      if (this.onSeatHover) {
        seatElement.addEventListener("mouseenter", e => {
          this.onSeatHover({ ...getDetail(), event: e });
        }, options);
      }
    });
  }

  updateSelectedSeats(seatIds) {
    this.selectedSeats = seatIds;
    return this.render();
  }

  updateBookings(bookings) {
    this.bookings = bookings;
    return this.render();
  }

  updateShowtime(showtimeId) {
    this.showtimeId = showtimeId;
    return this.render();
  }

  updateOccupiedSeats(occupiedSeatIds) {
    this.occupiedSeatIds = occupiedSeatIds;
    return this.render();
  }

  disposeFeatures() {
    clearTimeout(this.panzoomTimer);
    this.panzoomTimer = null;
    this.seatListenerController?.abort();
    this.seatListenerController = null;
    if (this.tooltipInstance) {
      this.tooltipInstance.destroy();
      this.tooltipInstance = null;
    }

    if (this.panzoomInstance) {
      this.panzoomInstance.dispose();
      this.panzoomInstance = null;
    }
  }

  destroy() {
    this.disposeFeatures();
    this.seatStatusMap = null;
    this.seatDetails = null;
    const container = document.getElementById(this.containerId);
    if (container) {
      container.innerHTML = "";
    }
  }

  renderError(message) {
    return `
      <div class="text-center py-12">
        <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-red-50 mb-4">
          <i class="fas fa-exclamation-circle text-4xl text-red-400"></i>
        </div>
        <p class="text-gray-700 font-semibold text-lg">${escapeHtml(message)}</p>
      </div>
    `;
  }

  getSeatStatusMap() {
    return this.seatStatusMap;
  }

  getSeatDetails() {
    return this.seatDetails;
  }

  getSelectedSeats() {
    return this.selectedSeats;
  }
}

export function createSeatMapViewer(options) {
  return new SeatMapViewer(options);
}
