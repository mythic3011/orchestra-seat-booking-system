import dayjs from "dayjs";
import page from "page";
import { SeatMap } from "@components/booking/SeatMap.js";
import { buildSeatStatusMap, getSeatColor, formatBookingTooltip } from "@utils/seatStatusCalculator.js";
import { generateFullId } from "@utils/seatIdHelper.js";
import { bookingService } from "@services/bookingService.js";
import { performanceAPI } from "@services/index.js";
import { ROUTES } from "@config/routes.js";
import { getPerformanceImageUrl, getImageFallbackSvg } from "@utils/imageUtils.js";
import { initSeatMapPanzoom } from "@utils/panzoomSeatMap.js";
import { SeatMapTooltip } from "@utils/ui/seatMapTooltip.js";
import { escapeHtml } from "@utils/utils.js";
import { renderChromeMethods } from "./performanceDetails/renderChrome.js";
import { interactionMethods } from "./performanceDetails/interaction.js";
import { showtimeBookingMethods } from "./performanceDetails/showtimeBookings.js";
import { seatMapMethods } from "./performanceDetails/seatMap.js";

const PerformanceDetailsPage = {
  title: "Performance Details | Admin",

  _currentPerformance: null,
  _currentVenue: null,
  _currentShowtimes: null,
  _currentTicketTypes: null,
  _bookingsData: null,
  _seatStatusMap: null,
  _selectedShowtimeId: null,
  _bookingsLoaded: false,
  _bookingsLoading: false,
  _bookingsError: null,
  _abortController: null,
  _bookingsCache: new Map(),
  _cacheTTL: 30000,
  _hoverDebounceTimer: null,
  _hoverDebounceDelay: 100,
  _seatMapTooltip: null,
  _panzoomInstance: null,
  _seatMapSetupTimer: null,
  _editMode: true,
  _selectedSeats: [],
  _contextMenu: null,
  _pollingInterval: null,
  _keyboardHandler: null,
  _undoStack: [],
  _redoStack: [],
  _seatFilter: null,

  async render(params) {
    const { id } = params;

    if (!id) {
      return this.renderError("Invalid performance ID", true);
    }

    // Show loading state while fetching performance data
    const loadingHtml = this.renderLoadingPage();

    // Return loading state immediately, then fetch data
    setTimeout(async () => {
      try {
        const response = await performanceAPI.getById(id);
        const performance = response.data?.performance || response.performance || response;

        // Validate performance data
        if (!performance || !performance.id) {
          throw new Error("Invalid performance data received");
        }

        this._currentPerformance = performance;
        this._currentVenue = performance.venue;
        this._currentShowtimes = performance.showtimes || [];
        this._currentTicketTypes = performance.pricingSections || performance.ticketTypes || [];

        // Update the page with actual content
        const container = document.getElementById("performance-details-container");
        if (container) {
          container.innerHTML = this.renderPageContent();
          // Re-attach event handlers after content update
          this.attachEventHandlers();
          // Load booking data
          await this.loadBookingData();
        }
      } catch (error) {
        console.error("Failed to load performance:", error);

        // Check if it's a 404 error (invalid performance ID)
        const isNotFound = error.response?.status === 404 ||
                          error.message?.includes("not found") ||
                          error.message?.includes("Invalid performance");

        const container = document.getElementById("performance-details-container");
        if (container) {
          container.innerHTML = this.renderError(
            isNotFound
              ? "Performance not found. The performance may have been deleted or the ID is invalid."
              : "Failed to load performance details. Please try again.",
            isNotFound
          );
          this.attachErrorHandlers();
        }
      }
    }, 0);

    return loadingHtml;
  },
  ...renderChromeMethods,
  ...interactionMethods,
  ...showtimeBookingMethods,
  ...seatMapMethods,
};

export default PerformanceDetailsPage;
