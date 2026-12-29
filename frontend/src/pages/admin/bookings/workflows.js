import dayjs from "dayjs";
import Swal from "sweetalert2";
import { FormComponents } from "@components/FormComponents.js";
import { handleApiError, bookingAPI } from "@services/index.js";
import { SwalColors } from "@utils/colors.js";
import { summarizeSeatTickets } from "@utils/booking/ticketSummary.js";
import { escapeCsvCell } from "@utils/reports/csvUtils.js";
import { getDisplayLabel } from "@utils/seatIdHelper.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml, formatCurrency } from "@utils/utils.js";

const SEAT_GRID_CONFIG = {
  rows: ["A", "B", "C", "D", "E", "F", "G", "H"],
  seatsPerRow: 15,
};

export const bookingWorkflowMethods = {
  async showBookingWorkflows(bookingId) {
    try {
      const response = await bookingAPI.getWorkflows(bookingId);
      const { paymentAdjustments, seatReviews } = response.data;
      const options = Object.fromEntries(paymentAdjustments
        .filter((entry) => !entry.resolvedAt)
        .map((entry) => [entry.id, `#${entry.id} · ${formatCurrency(entry.previousTotal)} → ${formatCurrency(entry.newTotal)}`]));
      const summary = document.createElement("p");
      summary.textContent = seatReviews.length
        ? seatReviews.map((entry) => `${entry.seatId} · ${entry.resolvedAt ? "resolved" : "needs review"}${entry.winnerBookingId ? ` (retained by booking #${entry.winnerBookingId})` : ""}`).join("\n")
        : "No historical seat conflicts.";
      summary.className = "whitespace-pre-line text-left";
      const pending = Object.keys(options).length > 0;
      const result = await Swal.fire({
        title: "Seat and Payment Review",
        html: summary,
        footer: pending ? "Reconcile only after verifying the adjustment outside this app." : "No outstanding payment adjustments.",
        ...(pending && { input: "select", inputOptions: options, inputPlaceholder: "Select an adjustment" }),
        showCancelButton: pending,
        confirmButtonText: pending ? "Mark reconciled" : "Close",
        inputValidator: (value) => pending && !value ? "Select an adjustment" : undefined,
      });
      if (pending && result.isConfirmed) {
        await bookingAPI.reconcileAdjustment(bookingId, result.value);
        const booking = this.bookings.find((entry) => entry.id === bookingId);
        if (booking) {
          booking.hasOpenPaymentAdjustment = Object.keys(options).length > 1;
          this.filterBookings();
        }
        notify.success("Payment adjustment reconciled");
      }
    } catch (error) {
      handleApiError(error, "Failed to update booking review");
    }
  },

  async refundBooking(bookingId) {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) {return;}

    const { value: refundData } = await Swal.fire({
      title: "<i class=\"fas fa-undo text-orange-600\"></i> Process Refund",
      html: this.generateRefundFormHTML(booking),
      width: "600px",
      showCancelButton: true,
      confirmButtonText: "Process Refund",
      cancelButtonText: "Cancel",
      confirmButtonColor: SwalColors.warning,
      didOpen: () => this.setupRefundHandlers(),
      preConfirm: () => this.validateRefundForm(booking.amount),
    });

    if (refundData) {
      await this.processRefund(booking, refundData);
    }
  },

  generateRefundFormHTML(booking) {
    return `
      <div class="text-left space-y-4">
        <div class="bg-gray-50 rounded-lg p-4 mb-4">
          <p class="text-sm"><span class="font-medium">Booking Reference:</span> ${escapeHtml(booking.bookingReference || booking.id)}</p>
          <p class="text-sm"><span class="font-medium">Original Amount:</span> ${formatCurrency(
        booking.amount
      )}</p>
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">Refund Type</label>
          <select id="refund-type" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500">
            <option value="full">Full Refund (${formatCurrency(
        booking.amount
      )})</option>
            <option value="partial">Partial Refund</option>
          </select>
        </div>

        <div id="partial-refund-container" style="display: none;">
          <label class="block text-sm font-medium text-gray-700 mb-1">Refund Amount (HKD)</label>
          <input id="refund-amount" type="number" max="${booking.amount
      }" min="1" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500" placeholder="Enter amount">
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">Refund Reason</label>
          <textarea id="refund-reason" rows="3" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500" placeholder="Enter reason for refund"></textarea>
        </div>
      </div>
    `;
  },

  setupRefundHandlers() {
    const typeSelect = document.getElementById("refund-type");
    const partialContainer = document.getElementById(
      "partial-refund-container"
    );

    typeSelect.addEventListener("change", () => {
      partialContainer.style.display =
        typeSelect.value === "partial" ? "block" : "none";
    });
  },

  validateRefundForm(maxAmount) {
    const type = document.getElementById("refund-type").value;
    const reason = document.getElementById("refund-reason").value;
    let amount = maxAmount;

    if (type === "partial") {
      const partialAmount = parseFloat(
        document.getElementById("refund-amount").value
      );
      if (
        isNaN(partialAmount) ||
        partialAmount <= 0 ||
        partialAmount > maxAmount
      ) {
        Swal.showValidationMessage(
          `Please enter a valid amount between 1 and ${maxAmount}`
        );
        return false;
      }
      amount = partialAmount;
    }

    if (!reason.trim()) {
      Swal.showValidationMessage("Please provide a reason for the refund");
      return false;
    }

    return { type, amount, reason };
  },

  async processRefund(booking, refundData) {
    await Swal.fire({
      title: "Refund Processed",
      html: this.generateRefundSuccessHTML(refundData),
      icon: "success",
      confirmButtonText: "Close",
    });

    if (refundData.type === "full") {
      booking.status = "cancelled";
    }
    booking.refunded = true;
    booking.refundAmount = refundData.amount;
    booking.refundReason = refundData.reason;

    this.filterBookings();
    notify.success(
      `Refund of ${formatCurrency(refundData.amount)} processed successfully`
    );
  },

  generateRefundSuccessHTML(refundData) {
    return `
      <div class="text-left space-y-3">
        <div class="bg-green-50 rounded-lg p-4">
          <p class="text-sm text-green-800 mb-2"><i class="fas fa-check-circle mr-2"></i>Refund successfully processed</p>
          <hr class="my-2 border-green-200">
          <p class="text-sm"><span class="font-medium">Amount:</span> ${formatCurrency(
      refundData.amount
    )}</p>
          <p class="text-sm"><span class="font-medium">Type:</span> ${refundData.type === "full" ? "Full Refund" : "Partial Refund"
      }</p>
          <p class="text-sm"><span class="font-medium">Reason:</span> ${escapeHtml(refundData.reason)
      }</p>
        </div>
      </div>
    `;
  },

  getBookedSeatsForPerformance(performanceId, excludeSeats = []) {
    const seats = this.bookings
      .filter(
        (b) =>
          String(b.performanceId) === String(performanceId) &&
          b.status !== "cancelled"
      )
      .flatMap((b) => (Array.isArray(b.seats) ? b.seats : []));
    const toLabel = (s) => {
      if (typeof s === "string") {return getDisplayLabel(s);}
      return (
        s.displayLabel ||
        s.seatNumber ||
        s.seat ||
        s.id ||
        getDisplayLabel(s.fullId || s.seatId || "")
      );
    };
    const exclude = excludeSeats;
    return seats
      .map((s) => toLabel(s))
      .filter((v) => v)
      .filter((seat) => !exclude.includes(seat));
  },

  generateSeatSelectionHTML(
    performance,
    selectedSeats,
    bookedSeats,
    currentSeats
  ) {
    return `
      <div class="text-left">
        ${this.renderSeatSelectionHeader(performance)}
        ${this.renderSeatSelectionLegend()}
        ${this.renderSelectedSeatsDisplay(selectedSeats)}
        ${this.renderSeatGrid(bookedSeats, currentSeats, selectedSeats)}
        ${this.renderSeatSelectionActions()}
      </div>
    `;
  },

  renderSeatSelectionHeader(performance) {
    const venueName = performance?.venueName || performance?.venue?.name || performance?.venue || "N/A";
    return `
      <div class="bg-gray-50 rounded-lg p-4 mb-4">
        <p class="text-sm mb-2"><span class="font-medium">Performance:</span> ${escapeHtml(performance?.title || "Unknown")}</p>
        <p class="text-sm"><span class="font-medium">Venue:</span> ${escapeHtml(venueName)}</p>
      </div>
    `;
  },

  renderSeatSelectionLegend() {
    return `
      <div class="flex items-center gap-4 mb-4 text-xs">
        <div class="flex items-center gap-1">
          <div class="w-6 h-6 bg-white border-2 border-gray-300 rounded"></div>
          <span>Available</span>
        </div>
        <div class="flex items-center gap-1">
          <div class="w-6 h-6 bg-indigo-600 rounded"></div>
          <span>Selected</span>
        </div>
        <div class="flex items-center gap-1">
          <div class="w-6 h-6 bg-gray-300 rounded"></div>
          <span>Booked</span>
        </div>
      </div>
    `;
  },

  updateStatsBar() {
    const stats = this.calculateStats();
    const html = stats.map((stat) => FormComponents.statCard(stat)).join("");
    const el = document.getElementById("bookingsStats");
    if (el) {el.innerHTML = html;}
  },

  renderSelectedSeatsDisplay(selectedSeats) {
    return `
      <div class="mb-4 p-3 bg-indigo-50 rounded-lg">
        <p class="text-sm font-medium text-indigo-900">
          Selected Seats (<span id="selected-count">${selectedSeats.length
      }</span>):
          <span id="selected-seats-display" class="font-normal">${escapeHtml(selectedSeats.join(", ") || "None")
      }</span>
        </p>
      </div>
    `;
  },

  renderSeatGrid(bookedSeats, currentSeats, selectedSeats) {
    const gridHTML = SEAT_GRID_CONFIG.rows
      .map((row) =>
        this.renderSeatRow(row, bookedSeats, currentSeats, selectedSeats)
      )
      .join("");

    return `
      <div class="bg-white border border-gray-200 rounded-lg p-4 max-h-96 overflow-y-auto">
        <div class="mb-4 text-center">
          <div class="inline-block bg-gray-800 text-white px-8 py-2 rounded-lg font-semibold">
            <i class="fas fa-tv mr-2"></i>STAGE
          </div>
        </div>
        <div id="seat-grid">
          ${gridHTML}
        </div>
      </div>
    `;
  },

  renderSeatRow(row, bookedSeats, currentSeats, selectedSeats) {
    const seatsHTML = Array.from(
      { length: SEAT_GRID_CONFIG.seatsPerRow },
      (_, i) => i + 1
    )
      .map((num) =>
        this.renderSeatButton(
          row,
          num,
          bookedSeats,
          currentSeats,
          selectedSeats
        )
      )
      .join("");

    return `
      <div class="mb-3">
        <div class="flex items-center gap-2 mb-2">
          <span class="font-semibold text-gray-700 w-6">${row}</span>
          <div class="flex flex-wrap gap-2">
            ${seatsHTML}
          </div>
        </div>
      </div>
    `;
  },

  renderSeatButton(row, num, bookedSeats, currentSeats, selectedSeats) {
    const seatId = `${row}${num}`;
    const isSelected = selectedSeats.includes(seatId);
    const isBooked =
      bookedSeats.includes(seatId) && !currentSeats.includes(seatId);

    let classes =
      "seat-btn w-10 h-10 rounded-lg font-medium text-xs transition-all duration-200 ";
    if (isBooked) {
      classes += "bg-gray-300 text-gray-500 cursor-not-allowed";
    } else if (isSelected) {
      classes += "bg-indigo-600 text-white hover:bg-indigo-700 shadow-md";
    } else {
      classes +=
        "bg-white border-2 border-gray-300 text-gray-700 hover:border-indigo-400 hover:bg-indigo-50";
    }

    return `
      <button
        type="button"
        class="${classes}"
        data-seat="${seatId}"
        ${isBooked ? "disabled" : ""}
      >
        ${num}
      </button>
    `;
  },

  renderSeatSelectionActions() {
    return `
      <div class="mt-4 flex gap-2">
        <button id="clear-selection-btn" type="button" class="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
          <i class="fas fa-times mr-2"></i>Clear Selection
        </button>
        <button id="select-row-btn" type="button" class="flex-1 px-4 py-2 bg-blue-100 text-blue-700 rounded-lg hover:bg-blue-200 transition-colors">
          <i class="fas fa-chair mr-2"></i>Select Row
        </button>
      </div>
    `;
  },

  setupSeatSelectionHandlers(selectedSeats, bookedSeats, currentSeats) {
    const updateDisplay = () => {
      $("#selected-count").text(selectedSeats.length);
      $("#selected-seats-display").text(selectedSeats.join(", ") || "None");
      Swal.getConfirmButton().textContent = `Confirm Selection (${selectedSeats.length})`;

      $(".seat-btn").each(function () {
        const seatId = $(this).attr("data-seat");
        if ($(this).prop("disabled")) {return;}

        if (selectedSeats.includes(seatId)) {
          $(this).attr(
            "class",
            "seat-btn w-10 h-10 rounded-lg font-medium text-xs transition-all duration-200 bg-indigo-600 text-white hover:bg-indigo-700 shadow-md"
          );
        } else {
          $(this).attr(
            "class",
            "seat-btn w-10 h-10 rounded-lg font-medium text-xs transition-all duration-200 bg-white border-2 border-gray-300 text-gray-700 hover:border-indigo-400 hover:bg-indigo-50"
          );
        }
      });
    };

    $(".seat-btn").on("click", function () {
      const seatId = $(this).attr("data-seat");
      const index = selectedSeats.indexOf(seatId);

      if (index > -1) {
        selectedSeats.splice(index, 1);
      } else {
        selectedSeats.push(seatId);
        selectedSeats.sort((a, b) => {
          const rowA = a.match(/[A-Z]/)[0];
          const rowB = b.match(/[A-Z]/)[0];
          const numA = parseInt(a.match(/\d+/)[0]);
          const numB = parseInt(b.match(/\d+/)[0]);
          if (rowA !== rowB) {return rowA.localeCompare(rowB);}
          return numA - numB;
        });
      }
      updateDisplay();
    });

    $("#clear-selection-btn").on("click", () => {
      selectedSeats.length = 0;
      updateDisplay();
    });

    $("#select-row-btn").on("click", () =>
      this.selectEntireRow(
        selectedSeats,
        bookedSeats,
        currentSeats,
        updateDisplay
      )
    );
  },

  async selectEntireRow(
    selectedSeats,
    bookedSeats,
    currentSeats,
    updateDisplay
  ) {
    const { value: row } = await Swal.fire({
      title: "Select Row",
      input: "select",
      inputOptions: SEAT_GRID_CONFIG.rows.reduce(
        (acc, r) => ({ ...acc, [r]: `Row ${r}` }),
        {}
      ),
      inputPlaceholder: "Choose a row",
      showCancelButton: true,
    });

    if (row) {
      const rowSeats = Array.from(
        { length: SEAT_GRID_CONFIG.seatsPerRow },
        (_, i) => `${row}${i + 1}`
      );
      const availableRowSeats = rowSeats.filter(
        (seat) => !bookedSeats.includes(seat) || currentSeats.includes(seat)
      );

      availableRowSeats.forEach((seat) => {
        if (!selectedSeats.includes(seat)) {
          selectedSeats.push(seat);
        }
      });

      selectedSeats.sort((a, b) => {
        const rowA = a.match(/[A-Z]/)[0];
        const rowB = b.match(/[A-Z]/)[0];
        const numA = parseInt(a.match(/\d+/)[0]);
        const numB = parseInt(b.match(/\d+/)[0]);
        if (rowA !== rowB) {return rowA.localeCompare(rowB);}
        return numA - numB;
      });

      updateDisplay();
    }
  },

  async emailBooking(bookingId) {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) {return;}

    const customer = this.getCustomerData(booking);

    const { value: emailData } = await Swal.fire({
      title: "<i class=\"fas fa-envelope text-purple-600\"></i> Send Email",
      html: this.generateEmailFormHTML(booking, customer),
      width: "600px",
      showCancelButton: true,
      confirmButtonText: "Send Email",
      cancelButtonText: "Cancel",
      confirmButtonColor: SwalColors.purple,
      didOpen: () => this.setupEmailHandlers(),
      preConfirm: () => this.validateEmailForm(),
    });

    if (emailData) {
      await this.sendEmail(booking, customer, emailData);
    }
  },

  generateEmailFormHTML(booking, customer) {
    return `
      <div class="text-left space-y-4">
        <div class="bg-gray-50 rounded-lg p-4 mb-4">
          <p class="text-sm"><span class="font-medium">To:</span> ${escapeHtml(customer.email)}</p>
          <p class="text-sm"><span class="font-medium">Customer:</span> ${escapeHtml(customer.name)}</p>
          <p class="text-sm"><span class="font-medium">Booking:</span> ${escapeHtml(booking.bookingReference || booking.id)}</p>
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">Email Template</label>
          <select id="email-template" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500">
            <option value="confirmation">Booking Confirmation</option>
            <option value="reminder">Event Reminder</option>
            <option value="update">Booking Update</option>
            <option value="cancellation">Cancellation Notice</option>
            <option value="custom">Custom Message</option>
          </select>
        </div>

        <div id="custom-message-container" style="display: none;">
          <label class="block text-sm font-medium text-gray-700 mb-1">Subject</label>
          <input id="email-subject" type="text" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 mb-2" placeholder="Email subject">

          <label class="block text-sm font-medium text-gray-700 mb-1">Message</label>
          <textarea id="email-message" rows="4" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500" placeholder="Enter your message"></textarea>
        </div>

        <div class="bg-blue-50 rounded-lg p-3">
          <p class="text-xs text-blue-800">
            <i class="fas fa-info-circle mr-1"></i>
            The email will include booking details, seat information, and QR code.
          </p>
        </div>
      </div>
    `;
  },

  setupEmailHandlers() {
    const templateSelect = document.getElementById("email-template");
    const customContainer = document.getElementById("custom-message-container");

    templateSelect.addEventListener("change", () => {
      customContainer.style.display =
        templateSelect.value === "custom" ? "block" : "none";
    });
  },

  validateEmailForm() {
    const template = document.getElementById("email-template").value;
    let subject = "";
    let message = "";

    if (template === "custom") {
      subject = document.getElementById("email-subject").value;
      message = document.getElementById("email-message").value;

      if (!subject.trim() || !message.trim()) {
        Swal.showValidationMessage("Please provide both subject and message");
        return false;
      }
    }

    return { template, subject, message };
  },

  async sendEmail(booking, customer, emailData) {
    const templateTitles = {
      confirmation: "Booking Confirmation",
      reminder: "Event Reminder",
      update: "Booking Update",
      cancellation: "Cancellation Notice",
      custom: emailData.subject,
    };

    await Swal.fire({
      title: "Email Sent Successfully",
      html: `
        <div class="text-left space-y-3">
          <div class="bg-green-50 rounded-lg p-4">
            <p class="text-sm text-green-800 mb-2"><i class="fas fa-check-circle mr-2"></i>Email sent successfully</p>
            <hr class="my-2 border-green-200">
            <p class="text-sm"><span class="font-medium">To:</span> ${escapeHtml(customer.email)}</p>
            <p class="text-sm"><span class="font-medium">Template:</span> ${escapeHtml(templateTitles[emailData.template])
        }</p>
            <p class="text-sm"><span class="font-medium">Booking Reference:</span> ${escapeHtml(booking.bookingReference || booking.id)}</p>
          </div>
        </div>
      `,
      icon: "success",
      confirmButtonText: "Close",
    });

    notify.success("Email sent successfully");
  },

  exportBookings() {
    const csv = this.bookingsToCSV();
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `bookings-${dayjs().format("YYYY-MM-DD")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify.success("Bookings exported successfully");
  },

  bookingsToCSV() {
    const headers = [
      "Booking Reference",
      "Performance",
      "Customer",
      "Email",
      "Seats",
      "Amount",
      "Status",
      "Date",
    ];
    const rows = this.filteredBookings.map((booking) => {
      const performance = this.getPerformanceById(booking.performanceId);
      const customer = this.getCustomerData(booking);
      const { seatLabels } = this.extractBookingSeats(booking);

      return [
        booking.bookingReference || booking.id,
        performance?.title || "Unknown",
        customer.name,
        customer.email,
        seatLabels.join("; "),
        booking.amount,
        booking.status,
        dayjs(booking.bookingDate || booking.date).format("YYYY-MM-DD HH:mm"),
      ];
    });

    return [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(","))
      .join("\n");
  },

  /**
   * Extract booking seat data from either seatTickets (new format) or seats (old format)
   * Returns seat labels, ticket info, and format indicator
   */
  extractBookingSeats(booking) {
    const summary = summarizeSeatTickets(booking.seatTickets);
    if (summary) {
      return summary;
    }

    // Fallback to old seats format
    const seats = this.extractSeatNumbers(booking.seats);
    const ticketTypeName =
      typeof booking.ticketType === "object"
        ? booking.ticketType?.name
        : booking.ticketType;

    return {
      seatLabels: seats,
      ticketInfo: ticketTypeName || null,
      isNewFormat: false
    };
  },
};
