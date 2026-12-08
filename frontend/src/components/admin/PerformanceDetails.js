
import dayjs from "dayjs";
import { SeatMap } from "../booking/SeatMap.js";
import { buildSeatStatusMap, getSeatColor, formatBookingTooltip } from "@utils/seatStatusCalculator.js";
import { generateFullId } from "@utils/seatIdHelper.js";
import { bookingService } from "@services/bookingService.js";
import { escapeHtml } from "@utils/utils.js";
import { detailsChromeMethods } from "./performanceDetailsView/chrome.js";
import { detailsBookingMethods } from "./performanceDetailsView/bookings.js";
import { detailsSeatMapMethods } from "./performanceDetailsView/seatMap.js";
import { detailsSectionMethods } from "./performanceDetailsView/sections.js";

export const PerformanceDetails = {
  _currentPerformance: null,
  _currentShowtimes: null,
  _bookingsData: null,
  _seatStatusMap: null,
  _selectedShowtimeId: null,
  _bookingsLoaded: false,
  _bookingsLoading: false,
  _bookingsError: null,
  _abortController: null,
  _bookingsCache: new Map(), // Cache for booking data with TTL
  _cacheTTL: 30000, // 30 seconds cache TTL
  _hoverDebounceTimer: null, // Timer for debouncing hover events
  _hoverDebounceDelay: 100, // 100ms debounce delay

  render(performance, venue, showtimes, ticketTypes) {
    this._currentPerformance = performance;
    this._currentShowtimes = showtimes;

    const tabNavigation = this.renderTabNavigation();
    const detailsContent = this.renderDetailsTab(performance, venue, showtimes, ticketTypes);
    const seatMapContent = this.renderSeatMapTab();

    return `
      <div class="text-left">
        ${tabNavigation}
        <div class="tab-content-container mt-4">
          ${detailsContent}
          ${seatMapContent}
        </div>
      </div>
    `;
  },

  ...detailsChromeMethods,
  ...detailsBookingMethods,
  ...detailsSeatMapMethods,
  ...detailsSectionMethods,
};
