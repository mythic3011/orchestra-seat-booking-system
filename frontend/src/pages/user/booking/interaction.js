import $ from "jquery";
import { storage } from "@services/storageService.js";
import { updateSeatSelectionAppearance } from "@utils/booking/seatUtils.js";
import { attachSeatTooltipListeners } from "@utils/booking/seatTooltip.js";
import { initSeatMapPanzoom } from "@utils/panzoomSeatMap.js";
import { getDisplayLabel } from "@utils/seatIdHelper.js";
import { notify } from "@utils/ui/notification.js";

import { submitBooking } from "./submission.js";
import { clearBookingError, showBookingError } from "./errorView.js";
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
    clearBookingError(this);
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
    const selectedIds = new Set(this.selectedSeats);
    const isSelectionDisabled = this.bookingStep !== 1;

    $("#seatMap svg g.interactive-seat").each(function () {
      const fullId = $(this).attr("data-full-id");
      const seatId = $(this).attr("data-seat-id");
      const id = fullId || seatId;
      const isSelected = selectedIds.has(id);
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
    return submitBooking(this);
  },

  showError(message, redirectSeconds = 5) {
    return showBookingError(this, message, redirectSeconds);
  },

};
