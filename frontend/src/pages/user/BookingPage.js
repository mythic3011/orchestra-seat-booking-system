
import dayjs from "dayjs";
import page from "page";
import Swal from "sweetalert2";

import {
  BookingProgress,
  BookingSummaryCard,
} from "@components/booking/index.js";
import { FormComponents } from "@components/FormComponents.js";
import { createLoadingState } from "@components/LoadingState.js";
import { SeatMap } from "@components/booking/SeatMap.js";
import { ROUTES } from "@config/routes.js";
import {
  getTierColors,
  getTierLabel,
  getTierBadge,
} from "@config/tierConfig.js";
import { bookingAPI, handleApiError } from "@services/apiClient.js";
import { bookingHelpers } from "@services/bookingHelpers.js";
import { performanceService } from "@services/performanceService.js";
import { ResponseExtractor } from "@services/responseExtractor.js";
import { storage } from "@services/storageService.js";
import { ticketTypeService } from "@services/ticketTypeService.js";
import { notificationHelpers } from "@services/notificationService.js";
import { updateSeatSelectionAppearance } from "@utils/booking/seatUtils.js";
import { attachSeatTooltipListeners } from "@utils/booking/seatTooltip.js";
import { ZonePricing } from "@utils/booking/zonePricing.js";
import { calculationService } from "@utils/calculations.js";
import { SwalColors } from "@utils/colors.js";
import { initSeatMapPanzoom } from "@utils/panzoomSeatMap.js";
import { generateFullId, getDisplayLabel, parseSeatId, extractSection, extractRow, displayedSeatNumber, shouldOmitSeatIndex } from "@utils/seatIdHelper.js";
import { bookingOutcomeCopy, placeBookingButtonLabel } from "@utils/booking/bookingStatusCopy.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";
import { captureBookingPage } from "./booking/lifecycle.js";
import { bookingZoomMethods } from "./booking/zoom.js";
import { bookingStepMethods } from "./booking/steps.js";
import { bookingInteractionMethods } from "./booking/interaction.js";
import { bookingPricingMethods } from "./booking/pricing.js";

export default {
  title: "Book Your Seats | WOM",
  performanceData: null,
  selectedSeats: [],
  seatTicketTypes: {},
  bookingStep: 1,
  selectedShowtimeId: null,
  _zoom: { scale: 1, tx: 0, ty: 0 },

  async render(params) {
    return `
      <main class="container mx-auto px-4 py-8">
        <div class="max-w-7xl mx-auto">
          ${FormComponents.pageHeader({
      title: "Book Your Seats",
      subtitle: "Select your seats and complete your booking",
      icon: "fa-ticket-alt",
    })}

          <div class="mb-6">
            <div id="progressStepsContainer" class="flex items-center justify-between">
              ${this.renderProgressSteps()}
            </div>
          </div>

          <div id="bookingContent">
            ${createLoadingState({ message: "Loading booking form..." })}
          </div>
        </div>
      </main>
    `;
  },

  ...bookingZoomMethods,
  async afterRender(params) {
    this.resetState();
    const task = captureBookingPage(this);
    if (!task.isCurrent()) {return;}

    const performanceId = params?.performance || params?.id || params?.p;
    const showtimeId = params?.showtime;

    if (!performanceId && !showtimeId) {
      this.showError("No performance selected. Please select a performance from our catalog to continue booking.", 5);
      return;
    }

    try {
      if (showtimeId && showtimeId !== "undefined") {
        const performances = await performanceService.getAll();
        if (!task.isCurrent()) {return;}
        this.performanceData = performances.find((p) => {
          if (!p.showtimes || !Array.isArray(p.showtimes)) {return false;}
          return p.showtimes.some((st) => st && st.id === showtimeId);
        });

        if (this.performanceData) {
          this.selectedShowtimeId = showtimeId;
        }
      } else if (performanceId && performanceId !== "undefined") {
        const performance = await performanceService.getById(performanceId);
        if (!task.isCurrent()) {return;}
        this.performanceData = performance;
      }

      if (!this.performanceData) {
        this.showError("The selected performance could not be found. It may have been removed or is no longer available.", 5);
        return;
      }

      await this.renderBookingForm();
    } catch (error) {
      if (!task.isCurrent()) {return;}
      console.error("Error loading performance:", error);
      this.showError("Failed to load performance data. Please check your connection and try again.", 5);
    }
  },

  ...bookingStepMethods,
  ...bookingInteractionMethods,
  ...bookingPricingMethods,
};
