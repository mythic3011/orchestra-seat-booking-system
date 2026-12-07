import $ from "jquery";
import page from "page";
import Swal from "sweetalert2";
import { ROUTES } from "@config/routes.js";
import { bookingAPI, handleApiError } from "@services/apiClient.js";
import { ResponseExtractor } from "@services/responseExtractor.js";
import { storage } from "@services/storageService.js";
import { notificationHelpers } from "@services/notificationService.js";
import { updateSeatSelectionAppearance } from "@utils/booking/seatUtils.js";
import { attachSeatTooltipListeners } from "@utils/booking/seatTooltip.js";
import { SwalColors } from "@utils/colors.js";
import { initSeatMapPanzoom } from "@utils/panzoomSeatMap.js";
import { getDisplayLabel, parseSeatId, extractSection, extractRow } from "@utils/seatIdHelper.js";
import { bookingOutcomeCopy } from "@utils/booking/bookingStatusCopy.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";

import { captureBookingPage, invalidateBookingPage } from "./lifecycle.js";

const interactionStates = new WeakMap();
let nextInteractionId = 0;

function releaseInteractions(owner) {
  const state = interactionStates.get(owner);
  if (!state) {return;}
  interactionStates.delete(owner);
  if (state.setupTimer !== null) {clearTimeout(state.setupTimer);}
  for (const timer of state.clampTimers) {clearTimeout(timer);}
  state.$root.off(state.namespace);
  if (owner._pz === state.panzoom) {owner._pz = null;}
  try {
    state.panzoom?.dispose();
  } finally {
    state.tooltipCleanup?.();
  }
}

export const bookingInteractionMethods = {
  attachEventListeners() {
    releaseInteractions(this);
    const root = document.getElementById("bookingContent");
    if (!root?.isConnected) {return;}
    const $root = $(root);
    const state = {
      $root,
      namespace: `.bookingInteractions${++nextInteractionId}`,
      setupTimer: null,
      clampTimers: new Set(),
      panzoom: null,
      tooltipCleanup: null,
    };
    interactionStates.set(this, state);
    const pageTask = captureBookingPage(this);
    const isCurrent = () => interactionStates.get(this) === state && pageTask.isCurrent();
    const self = this;

    $root
      .on(`click${state.namespace}`, ".seat-btn", function () {
        const seatId = $(this).data("seat");
        self.toggleSeat(seatId);
      });

    $root
      .on(`click${state.namespace}`, "g.interactive-seat", function (e) {
        const fullId = $(this).attr("data-full-id");
        const seatStatus = $(this).attr("data-status");

        if (!fullId) {return;}

        // Prevent selection of occupied seats
        if (seatStatus === "occupied") {
          notify.error("This seat is already booked");
          return;
        }

        self.toggleSeat(fullId);
      });

    $root
      .on(`keydown${state.namespace}`, "g.interactive-seat", function (e) {
        if (e.key !== "Enter" && e.key !== " ") {return;}
        const fullId = $(this).attr("data-full-id");
        const seatStatus = $(this).attr("data-status");

        if (!fullId) {return;}

        // Prevent selection of occupied seats
        if (seatStatus === "occupied") {
          notify.error("This seat is already booked");
          return;
        }

        e.preventDefault();
        self.toggleSeat(fullId);
      });

    const map = root.querySelector("#seatMap");
    if (map) {
      state.setupTimer = setTimeout(() => {
        state.setupTimer = null;
        if (!isCurrent() || !map.isConnected || root.querySelector("#seatMap") !== map) {return;}
        this._pz = state.panzoom = initSeatMapPanzoom(map);
        const svg = map.querySelector("svg");
        if (svg) {
          state.tooltipCleanup = attachSeatTooltipListeners(svg);
          $(svg).find("g.interactive-seat").attr("tabindex", "0");
        }
      }, 100);
    }

    $root
      .on(`click${state.namespace}`, ".zoom-btn", function () {
        const action = $(this).data("zoom");
        if (!self._pz) {return;}
        if (action === "in") {self._pz.smoothZoom(0, 0, 1.15);}
        if (action === "out") {self._pz.smoothZoom(0, 0, 0.85);}
        if (action === "reset") {
          if (self._pz._fit) {self._pz._fit();}
          else if (self._pz._center) {self._pz._center();}
        }
        const panzoom = state.panzoom;
        if (panzoom?._clamp) {
          const timer = setTimeout(() => {
            state.clampTimers.delete(timer);
            if (isCurrent() && state.panzoom === panzoom) {panzoom._clamp();}
          }, 160);
          state.clampTimers.add(timer);
        }
      });

    $root
      .on(`wheel${state.namespace}`, function () { });
    $root
      .on(`click${state.namespace}`, "#continueToTickets", async function () {
        if (self.selectedSeats.length > 0) {
          self.bookingStep = 2;
          await self.renderBookingForm();
          if (pageTask.isCurrent()) {self.updateProgressSteps();}
        } else {
          notify.warning("Please select at least one seat");
        }
      });

    $root
      .on(`click${state.namespace}`, ".assign-ticket-btn", async function () {
        const seat = $(this).data("seat");
        const ticketData = $(this).data("ticket");
        self.seatTicketTypes[seat] = ticketData;
        await self.renderBookingForm();
        if (pageTask.isCurrent()) {self.updateProgressSteps();}
      });

    $root
      .on(`click${state.namespace}`, ".change-ticket-btn", async function () {
        const seat = $(this).data("seat");
        delete self.seatTicketTypes[seat];
        await self.renderBookingForm();
        if (pageTask.isCurrent()) {self.updateProgressSteps();}
      });

    $root
      .on(`click${state.namespace}`, "#backToSeats", async function () {
        self.bookingStep = 1;
        await self.renderBookingForm();
        if (pageTask.isCurrent()) {self.updateProgressSteps();}
      });

    $root
      .on(`click${state.namespace}`, "#continueToReview", async function () {
        const allAssigned = self.selectedSeats.every(
          (seat) => self.seatTicketTypes[seat]
        );
        if (allAssigned) {
          self.bookingStep = 3;
          await self.renderBookingForm();
          if (pageTask.isCurrent()) {self.updateProgressSteps();}
        } else {
          notify.warning("Please assign ticket types to all seats");
        }
      });

    $root
      .on(`click${state.namespace}`, "#backToTickets", async function () {
        self.bookingStep = 2;
        await self.renderBookingForm();
        if (pageTask.isCurrent()) {self.updateProgressSteps();}
      });

    $root
      .on(`click${state.namespace}`, "#continueToBooking", async function () {
        const user = storage.getUser();

        // Validate guest information if not logged in
        if (!user) {
          const guestName = $root.find("#guestName").val()?.trim();
          const guestEmail = $root.find("#guestEmail").val()?.trim();
          const guestPhone = $root.find("#guestPhone").val()?.trim();

          if (!guestName || !guestEmail || !guestPhone) {
            notify.error("Please fill in all contact information");
            return;
          }

          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          if (!emailRegex.test(guestEmail)) {
            notify.error("Please enter a valid email address");
            return;
          }
        }

        self.bookingStep = 4;
        await self.renderBookingForm();
        if (pageTask.isCurrent()) {self.updateProgressSteps();}
      });

    $root
      .on(`click${state.namespace}`, "#backToReview", async function () {
        self.bookingStep = 3;
        await self.renderBookingForm();
        if (pageTask.isCurrent()) {self.updateProgressSteps();}
      });

    $root
      .on(`click${state.namespace}`, "#submitBooking", function () {
        if (!$(this).prop("disabled")) {
          self.confirmBooking();
        }
      });

    // Add real-time validation for guest form fields
    $root.on(`blur${state.namespace}`, "#guestEmail", function () {
      const email = $(this).val()?.trim();
      if (email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
          $(this).addClass("border-red-500");
          if (!$(this).next(".error-message").length) {
            $(this).after("<p class=\"error-message text-xs text-red-600 mt-1\"><i class=\"fas fa-exclamation-circle mr-1\"></i>Please enter a valid email address</p>");
          }
        } else {
          $(this).removeClass("border-red-500").addClass("border-green-500");
          $(this).next(".error-message").remove();
        }
      }
    });

    $root.on(`blur${state.namespace}`, "#guestPhone", function () {
      const phone = $(this).val()?.trim();
      if (phone && phone.length < 8) {
        $(this).addClass("border-red-500");
        if (!$(this).next(".error-message").length) {
          $(this).after("<p class=\"error-message text-xs text-red-600 mt-1\"><i class=\"fas fa-exclamation-circle mr-1\"></i>Please enter a valid phone number</p>");
        }
      } else if (phone) {
        $(this).removeClass("border-red-500").addClass("border-green-500");
        $(this).next(".error-message").remove();
      }
    });

    $root.on(`blur${state.namespace}`, "#guestName", function () {
      const name = $(this).val()?.trim();
      if (name && name.length < 2) {
        $(this).addClass("border-red-500");
        if (!$(this).next(".error-message").length) {
          $(this).after("<p class=\"error-message text-xs text-red-600 mt-1\"><i class=\"fas fa-exclamation-circle mr-1\"></i>Please enter your full name</p>");
        }
      } else if (name) {
        $(this).removeClass("border-red-500").addClass("border-green-500");
        $(this).next(".error-message").remove();
      }
    });
  },

  cleanupBookingInteractions() {
    releaseInteractions(this);
  },

  cleanup() {
    invalidateBookingPage(this);
    releaseInteractions(this);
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

  calculateTotalPrice() {
    return this.selectedSeats.reduce((sum, seat) => {
      const assigned = this.seatTicketTypes[seat];
      return sum + (assigned ? assigned.price : 0);
    }, 0);
  },

  async toggleSeat(seatId) {
    // Disable seat selection after step 1
    if (this.bookingStep !== 1) {
      notify.warning("Please go back to seat selection to change your seats");
      return;
    }

    // Check if seat is occupied before allowing selection
    const seatElement = $(`#seatMap svg g.interactive-seat[data-full-id="${seatId}"]`);
    const seatStatus = seatElement.attr("data-status");

    if (seatStatus === "occupied") {
      notify.error("This seat is already booked and cannot be selected");
      return;
    }

    const index = this.selectedSeats.indexOf(seatId);
    if (index > -1) {
      this.selectedSeats.splice(index, 1);
      delete this.seatTicketTypes[seatId];
    } else {
      this.selectedSeats.push(seatId);
    }
    this.selectedSeats.sort();
    this.updateSeatSelection();
  },

  updateSeatSelection() {
    const self = this;
    const isSelectionDisabled = this.bookingStep !== 1;

    $("#seatMap svg g.interactive-seat").each(function () {
      const fullId = $(this).attr("data-full-id");
      const seatId = $(this).attr("data-seat-id");
      const id = fullId || seatId;
      const isSelected = self.selectedSeats.includes(id);
      const isBooked = $(this).attr("data-status") === "occupied";

      // Disable pointer events on steps 2+
      if (isSelectionDisabled) {
        $(this).css({
          "pointer-events": "none",
          "cursor": "not-allowed",
          "opacity": "0.7"
        });
      } else if (!isBooked) {
        $(this).css({
          "pointer-events": "auto",
          "cursor": "pointer",
          "opacity": "1"
        });
      }

      if (!isBooked) {
        updateSeatSelectionAppearance(this, isSelected);
      }
    });

    $("#bookingContent .text-2xl.font-bold.text-indigo-600").text(
      this.selectedSeats.length
    );

    const selectedSeatsDisplay =
      this.selectedSeats.length > 0
        ? this.selectedSeats.map((s) => getDisplayLabel(s)).join(", ")
        : "Click on available seats to select";
    $("#bookingContent .min-h-\\[20px\\]").text(selectedSeatsDisplay);

    $("#continueToTickets").prop("disabled", this.selectedSeats.length === 0);

    this.updateProgressSteps();
    this.updateBookingSummary();
  },

  updateBookingSummary() {
    const totalPrice = this.calculateTotalPrice();

    const summaryHTML = this.renderBookingSummary();
    $("#bookingContent").parent().find(".lg\\:col-span-4").html(summaryHTML);
  },

  updateProgressSteps() {
    $("#progressStepsContainer").html(this.renderProgressSteps());
  },

  async confirmBooking() {
    if (this._submitting) {
      return;
    }
    this._submitting = true;
    const user = storage.getUser();
    let customerInfo = null;

    if (!user) {
      // Handle guest booking - validate guest information
      const guestName = $("#guestName").val()?.trim();
      const guestEmail = $("#guestEmail").val()?.trim();
      const guestPhone = $("#guestPhone").val()?.trim();

      if (!guestName || !guestEmail || !guestPhone) {
        notify.error("Please fill in all contact information");
        this._submitting = false;
        return;
      }

      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(guestEmail)) {
        notify.error("Please enter a valid email address");
        this._submitting = false;
        return;
      }

      customerInfo = {
        name: guestName,
        email: guestEmail,
        phone: guestPhone,
        isGuest: true
      };
    } else {
      customerInfo = {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        isGuest: false
      };
    }

    const totalPrice = this.calculateTotalPrice();

    const seatBreakdown = this.selectedSeats
      .map((seat) => {
        const ticket = this.seatTicketTypes[seat];
        return `${escapeHtml(seat)}: ${escapeHtml(ticket?.name)} ($${Number(ticket?.price) || 0})`;
      })
      .join("<br>");

    const result = await Swal.fire({
      title: "Confirm Booking Request",
      html: `
        <div class="text-left space-y-3">
          <p class="text-gray-700">Submit this booking request? No payment will be collected in this step.</p>
          <div class="bg-gray-100 p-4 rounded-lg space-y-2 text-sm">
            <div class="flex justify-between">
              <span class="text-gray-600">Performance:</span>
              <span class="font-semibold text-gray-900">${escapeHtml(this.performanceData.title)}</span>
            </div>
            <div class="border-t border-gray-300 pt-2 mt-2">
              <p class="text-gray-600 mb-1">Seats & Tickets:</p>
              <div class="text-xs text-gray-700 space-y-1">
                ${seatBreakdown}
              </div>
            </div>
            <div class="flex justify-between border-t border-gray-300 pt-2 mt-2">
              <span class="text-gray-600 font-semibold">Total:</span>
              <span class="font-semibold text-indigo-600 text-lg">$${totalPrice}</span>
            </div>
          </div>
        </div>
      `,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Yes, Book Now",
      cancelButtonText: "Cancel",
      confirmButtonColor: SwalColors.primary,
      cancelButtonColor: SwalColors.cancel,
    });

    if (result.isConfirmed) {
      try {
        // Transform seatTicketTypes to seatTickets array format
        const seatTickets = this.selectedSeats.map((seatId) => {
          const ticket = this.seatTicketTypes[seatId];
          const parsed = parseSeatId(seatId);

          return {
            seatId: seatId,
            seatLabel: getDisplayLabel(seatId),
            ticketTypeId: String(ticket.id),
            ticketTypeName: String(ticket.name),
            price: Number(ticket.price),
            basePrice: Number(ticket.basePrice || ticket.price),
            section: parsed?.section || extractSection(seatId) || "",
            row: parsed?.row || extractRow(seatId) || ""
          };
        });

        const booking = {
          performanceId: this.performanceData.id,
          showtimeId: this.selectedShowtimeId,
          seats: this.selectedSeats,
          seatTickets: seatTickets,
          amount: Number(totalPrice),
          customerInfo,
        };

        const createResp = await bookingAPI.create(booking);
        const createdBooking =
          ResponseExtractor.extractSingle(createResp, "booking") ||
          createResp?.data?.booking ||
          createResp?.booking ||
          createResp;
        const bookingId =
          createdBooking?.bookingReference || createdBooking?.id || "";

        const outcome = bookingOutcomeCopy(
          createdBooking || { status: "pending", paymentStatus: "pending" }
        );
        if (user && outcome.notify === "confirmed") {
          const seatInfo = this.selectedSeats.length > 1
            ? `${this.selectedSeats.length} seats`
            : `Seat ${this.selectedSeats[0]}`;
          notificationHelpers.bookingConfirmed(
            bookingId,
            this.performanceData.title,
            seatInfo
          );
        }

        Swal.fire({
          title: `${outcome.title}`,
          html: `
          <div class="text-center space-y-4">
            <div class="text-6xl text-green-500 mb-4">
              <i class="fas fa-check-circle"></i>
            </div>
            <p class="text-gray-700">${outcome.body}</p>
            <div class="bg-gray-100 p-4 rounded-lg">
              <p class="text-sm text-gray-600">Booking Reference</p>
              <p class="text-xl font-mono font-bold text-gray-900">${bookingId}</p>
            </div>
            ${customerInfo.isGuest ? `
              <div class="bg-blue-50 border border-blue-200 rounded-lg p-3 mt-3">
                <p class="text-sm text-blue-800">
                  <i class="fas fa-info-circle mr-1"></i>
                  Please save your booking reference. You'll need it to view or manage your booking.
                </p>
              </div>
            ` : ""}
          </div>
        `,
          icon: "success",
          confirmButtonText: user ? "View My Bookings" : "Go to Homepage",
          confirmButtonColor: SwalColors.success,
        }).then(() => {
          if (user) {
            page(ROUTES.USER.BOOKINGS);
          } else {
            page(ROUTES.HOME);
          }
        });
      } catch (error) {
        console.error("Error creating booking:", error);
        handleApiError(error);
        Swal.fire({
          title: "Booking Failed",
          text: "There was an error creating your booking. Please try again.",
          icon: "error",
          confirmButtonColor: SwalColors.danger,
        });
      }
    }
    this._submitting = false;
  },

  showError(message, redirectSeconds = 5) {
    let countdown = redirectSeconds;

    const updateCountdown = () => {
      $("#countdown").text(countdown);
      countdown--;

      if (countdown < 0) {
        page(ROUTES.PUBLIC.PERFORMANCES);
      }
    };

    $("#bookingContent").html(`
      <div class="max-w-2xl mx-auto text-center py-20">
        <div class="bg-red-50 border-2 border-red-200 rounded-lg p-8 mb-6">
          <div class="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <i class="fas fa-exclamation-triangle text-4xl text-red-500"></i>
          </div>
          <h2 class="text-2xl font-bold text-gray-900 mb-3">Booking Error</h2>
          <p class="text-gray-700 text-lg mb-4">${message}</p>

          <div class="bg-white border border-red-200 rounded-lg p-4 mb-4">
            <p class="text-sm text-gray-600 mb-2">
              <i class="fas fa-info-circle text-blue-500 mr-1"></i>
              You will be redirected to the performances page in <span id="countdown" class="font-bold text-red-600">${redirectSeconds}</span> seconds
            </p>
            <div class="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
              <div id="progressBar" class="bg-red-500 h-2 transition-all duration-1000" style="width: 100%"></div>
            </div>
          </div>

          <div class="flex gap-3 justify-center">
            <a href="${ROUTES.PUBLIC.PERFORMANCES}" data-link class="inline-flex items-center gap-2 px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-semibold shadow-md hover:shadow-lg">
              <i class="fas fa-music"></i>
              <span>Browse Performances</span>
            </a>
            <a href="${ROUTES.HOME}" data-link class="inline-flex items-center gap-2 px-6 py-3 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors font-semibold shadow-md hover:shadow-lg">
              <i class="fas fa-home"></i>
              <span>Go Home</span>
            </a>
          </div>
        </div>

        <div class="text-left bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h3 class="font-semibold text-blue-900 mb-2 flex items-center">
            <i class="fas fa-lightbulb text-yellow-500 mr-2"></i>
            How to Book Tickets
          </h3>
          <ol class="text-sm text-blue-800 space-y-1 list-decimal list-inside">
            <li>Browse available performances</li>
            <li>Select a performance you'd like to attend</li>
            <li>Choose your preferred showtime</li>
            <li>Click "Book Now" to start your booking</li>
          </ol>
        </div>
      </div>
    `);

    // Start countdown
    const countdownInterval = setInterval(updateCountdown, 1000);

    // Update progress bar
    const progressInterval = setInterval(() => {
      const remaining = countdown + 1;
      const percentage = (remaining / redirectSeconds) * 100;
      $("#progressBar").css("width", `${percentage}%`);

      if (countdown < 0) {
        clearInterval(countdownInterval);
        clearInterval(progressInterval);
      }
    }, 100);

    // Show notification
    notify.error(message);
  },

};
