import dayjs from "dayjs";
import Swal from "sweetalert2";
import { SeatMap } from "@components/SeatMap.js";
import { performanceService, handleApiError, bookingAPI } from "@services/index.js";
import { updateSeatSelectionAppearance } from "@utils/booking/seatUtils.js";
import { attachSeatTooltipListeners } from "@utils/booking/seatTooltip.js";
import { SwalColors } from "@utils/colors.js";
import { ResponseExtractor } from "@services/responseExtractor.js";
import {
  getStatusConfig,
  STATUS_CONFIGS,
} from "@utils/status.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml, formatCurrency } from "@utils/utils.js";

export const bookingDetailMethods = {
  viewBooking(bookingId) {
    if (!this.bookings || !Array.isArray(this.bookings)) {
      notify.error("Bookings are unavailable");
      return;
    }

    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) {return;}

    const performance = this.getPerformanceById(booking.performanceId);
    const performanceData = this.getPerformanceData(booking, performance);
    const customer = this.getCustomerData(booking);
    const seats = Array.isArray(booking.seats) ? booking.seats : [];

    Swal.fire({
      title: "<i class=\"fas fa-ticket-alt text-indigo-600\"></i> Booking Details",
      html: this.generateBookingDetailsHTML(
        booking,
        performanceData,
        customer,
        seats
      ),
      width: "800px",
      confirmButtonText: "Close",
      confirmButtonColor: "#4f46e5",
    });
  },

  generateBookingDetailsHTML(booking, performanceData, customer, seats) {
    const statusConfig = getStatusConfig(
      booking.status || "pending",
      "booking"
    );

    return `
      <div class="text-left space-y-4">
        ${this.renderBookingInfoSection(booking, statusConfig)}
        ${this.renderPerformanceInfoSection(performanceData)}
        ${this.renderCustomerInfoSection(customer)}
        ${this.renderSeatsDetailsSection(
      seats,
      booking.amount || booking.totalAmount,
      booking
    )}
      </div>
    `;
  },

  renderBookingInfoSection(booking, statusConfig) {
    return `
      <div class="bg-gray-50 rounded-lg p-4">
        <h3 class="font-semibold text-gray-900 mb-2">
          <i class="fas fa-info-circle text-gray-600 mr-2"></i>Booking Information
        </h3>
        <div class="space-y-2 text-sm">
          <p><span class="font-medium">Booking Reference:</span> <span class="font-mono font-semibold text-indigo-700">${escapeHtml(booking.bookingReference || booking.id)}</span></p>
          <p><span class="font-medium">Booking Date:</span> ${dayjs(
        booking.bookingDate || booking.date
      ).format("MMMM D, YYYY h:mm A")}</p>
          <p>
            <span class="font-medium">Status:</span>
            <span class="px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 ${statusConfig.badgeClass
      }">
              <i class="fas ${statusConfig.icon}"></i>
              ${statusConfig.text}
            </span>
          </p>
        </div>
      </div>
    `;
  },

  renderPerformanceInfoSection(performanceData) {
    const dateDisplay = performanceData.date
      ? dayjs(performanceData.date).format("MMMM D, YYYY")
      : "N/A";

    const venueName = performanceData.venueName || performanceData.venue?.name || performanceData.venue || "N/A";
    return `
      <div class="bg-blue-50 rounded-lg p-4">
        <h3 class="font-semibold text-gray-900 mb-2">
          <i class="fas fa-music text-indigo-600 mr-2"></i>Performance
        </h3>
        <div class="space-y-2 text-sm">
          <p class="font-semibold text-indigo-900 text-base">${escapeHtml(performanceData.title)}</p>
          <p><span class="font-medium">Venue:</span> ${escapeHtml(venueName)}</p>
          <p><span class="font-medium">Date:</span> ${dateDisplay}</p>
        </div>
      </div>
    `;
  },

  renderCustomerInfoSection(customer) {
    const phoneDisplay = customer.phone
      ? `<p><span class="font-medium">Phone:</span> ${escapeHtml(customer.phone)}</p>`
      : "";

    return `
      <div class="bg-purple-50 rounded-lg p-4">
        <h3 class="font-semibold text-gray-900 mb-2">
          <i class="fas fa-user text-purple-600 mr-2"></i>Customer
        </h3>
        <div class="space-y-2 text-sm">
          <p><span class="font-medium">Name:</span> ${escapeHtml(customer.name)}</p>
          <p><span class="font-medium">Email:</span> ${escapeHtml(customer.email)}</p>
          ${phoneDisplay}
        </div>
      </div>
    `;
  },

  renderSeatsDetailsSection(seats, totalAmount, booking) {
    // Use seatTickets if available (new format)
    const seatsToRender = booking?.seatTickets && Array.isArray(booking.seatTickets) && booking.seatTickets.length > 0
      ? booking.seatTickets
      : (Array.isArray(seats) ? seats : []);

    const seatRows = seatsToRender
      .map((seat, index) => {
        const seatData = this.parseSeatDetails(seat, index);
        return this.renderSeatDetailRow(seatData);
      })
      .join("");

    return `
      <div class="bg-green-50 rounded-lg p-4 border-2 border-green-300 shadow-sm">
        <h3 class="font-semibold text-gray-900 mb-3">
          <i class="fas fa-chair text-green-600 mr-2"></i>Seats Details
        </h3>
        <div class="bg-white rounded-lg overflow-hidden shadow-sm">
          <table class="w-full">
            <thead class="bg-gray-100 border-b border-gray-200">
              <tr>
                <th class="py-2 px-3 text-left text-xs font-semibold text-gray-700">#</th>
                <th class="py-2 px-3 text-left text-xs font-semibold text-gray-700">Seat</th>
                <th class="py-2 px-3 text-left text-xs font-semibold text-gray-700">Section/Zone</th>
                <th class="py-2 px-3 text-left text-xs font-semibold text-gray-700">Ticket Type</th>
                <th class="py-2 px-3 text-right text-xs font-semibold text-gray-700">Price</th>
              </tr>
            </thead>
            <tbody>
              ${seatRows}
            </tbody>
            <tfoot class="bg-gray-50 border-t-2 border-gray-300">
              <tr>
                <td colspan="4" class="py-3 px-3 text-sm font-semibold text-gray-900 text-right">Total Amount:</td>
                <td class="py-3 px-3 text-right">
                  <span class="text-lg font-bold text-green-700">${formatCurrency(
      totalAmount
    )}</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;
  },

  async cancelBooking(bookingId) {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) {return;}

    const result = await Swal.fire({
      title: "Cancel Booking?",
      html: `Are you sure you want to cancel booking <strong>${escapeHtml(bookingId)}</strong>?<br><br><span class="text-sm text-gray-600">This action cannot be undone.</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: SwalColors.danger,
      confirmButtonText: "Yes, Cancel Booking",
      cancelButtonText: "No, Keep It",
    });

    if (result.isConfirmed) {
      try {
        await bookingAPI.cancel(bookingId);

        const bookingIndex = this.bookings.findIndex((b) => b.id === bookingId);
        if (bookingIndex !== -1) {
          this.bookings[bookingIndex].status = "cancelled";
          this.bookings[bookingIndex].hasOpenSeatReview = false;
        }

        this.filterBookings();
        notify.success("Booking cancelled successfully");
      } catch (error) {
        handleApiError(error, "Failed to cancel booking");
      }
    }
  },

  async confirmBooking(bookingId) {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) {return;}

    const result = await Swal.fire({
      title: "Confirm Booking?",
      html: `Confirm booking <strong>${escapeHtml(bookingId)}</strong>?<br><br><span class="text-sm text-gray-600">This will change the status to confirmed.</span>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: SwalColors.success,
      confirmButtonText: "Yes, Confirm",
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      try {
        await bookingAPI.confirm(bookingId);

        const bookingIndex = this.bookings.findIndex((b) => b.id === bookingId);
        if (bookingIndex !== -1) {
          this.bookings[bookingIndex].status = "confirmed";
        }

        this.filterBookings();
        notify.success("Booking confirmed successfully");
      } catch (error) {
        handleApiError(error, "Failed to confirm booking");
      }
    }
  },

  async editBooking(bookingId) {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) {return;}

    const customer = this.getCustomerData(booking);

    const { value: formValues } = await Swal.fire({
      title: `
        <div class="flex items-center justify-center gap-3 text-gray-900">
          <div class="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg">
            <i class="fas fa-edit text-white text-lg"></i>
          </div>
          <span class="text-2xl font-bold">Edit Booking</span>
        </div>
      `,
      html: this.generateEditBookingFormHTML(booking, customer.email),
      width: "700px",
      showCancelButton: true,
      confirmButtonText: "<i class=\"fas fa-save mr-2\"></i>Save Changes",
      cancelButtonText: "<i class=\"fas fa-times mr-2\"></i>Cancel",
      confirmButtonColor: "#4f46e5",
      cancelButtonColor: "#6b7280",
      customClass: {
        popup: "rounded-2xl shadow-2xl",
        confirmButton: "rounded-xl px-6 py-3 font-bold shadow-lg hover:shadow-xl transition-all",
        cancelButton: "rounded-xl px-6 py-3 font-semibold",
      },
      didOpen: () => this.setupEditBookingHandlers(booking),
      preConfirm: () => this.validateEditBookingForm(),
    });

    if (formValues) {
      try {
        const response = await bookingAPI.update(bookingId, formValues);
        const updatedBooking = ResponseExtractor.extractSingle(response, "booking");

        const bookingIndex = this.bookings.findIndex((b) => b.id === bookingId);
        if (bookingIndex !== -1) {
          this.bookings[bookingIndex] = {
            ...this.bookings[bookingIndex],
            ...updatedBooking,
            ...(formValues.seats && { hasOpenSeatReview: false }),
            ...(formValues.status === "cancelled" && { hasOpenSeatReview: false }),
            ...(Number(this.bookings[bookingIndex].totalAmount) !== Number(updatedBooking.totalAmount) && {
              hasOpenPaymentAdjustment: true,
            }),
          };
        }

        this.filterBookings();

        await Swal.fire({
          icon: "success",
          title: "Booking Updated!",
          html: `
            <div class="text-center">
              <p class="text-gray-600 mb-2">Booking <strong class="text-indigo-600">#${escapeHtml(bookingId)}</strong> has been updated successfully.</p>
              <div class="mt-4 p-3 bg-green-50 rounded-lg border border-green-200">
                <p class="text-sm text-green-800">
                  <i class="fas fa-check-circle mr-1"></i>
                  Any price difference is recorded under Seat and Payment Review.
                </p>
              </div>
            </div>
          `,
          confirmButtonText: "Got it!",
          confirmButtonColor: "#10b981",
          customClass: {
            popup: "rounded-2xl",
            confirmButton: "rounded-xl px-6 py-3 font-bold",
          },
        });

        notify.success("Booking updated successfully");
      } catch (error) {
        handleApiError(error, "Failed to update booking");
      }
    }
  },

  generateEditBookingFormHTML(booking, customerEmail) {
    // Prefer seatTickets for better seat information
    const seats = (booking.seatTickets && Array.isArray(booking.seatTickets) && booking.seatTickets.length > 0)
      ? booking.seatTickets
      : (Array.isArray(booking.seats) ? booking.seats : []);

    return `
      <div class="text-left space-y-5 p-1">
        <!-- Booking Reference (Read-only) -->
        <div class="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-xl p-4 border-2 border-indigo-200">
          <label class="block text-xs font-bold text-indigo-900 uppercase tracking-wider mb-2">
            <i class="fas fa-hashtag mr-1"></i>Booking Reference
          </label>
          <input
            id="edit-booking-id"
            type="text"
            value="${escapeHtml(booking.bookingReference || booking.id)}"
            disabled
            class="w-full px-4 py-3 bg-white border-2 border-indigo-100 rounded-xl font-mono font-bold text-indigo-700 text-lg cursor-not-allowed"
          >
        </div>

        <!-- Performance Selection -->
        ${this.renderEditPerformanceSelect(booking.performanceId)}

        <!-- Customer Selection -->
        ${this.renderEditCustomerSelect(customerEmail)}

        <!-- Seats Selection -->
        ${this.renderEditSeatsField(seats)}

        <!-- Amount -->
        <div>
          <label class="block text-sm font-bold text-gray-700 mb-2">
            <i class="fas fa-dollar-sign mr-1.5 text-green-600"></i>Amount (HKD)
          </label>
          <input
            type="number"
            value="${escapeHtml(booking.amount)}"
            readonly
            class="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-green-500 focus:border-green-500 font-semibold text-lg transition-all"
            placeholder="0.00"
          >
        </div>

        <!-- Status -->
        ${this.renderEditStatusSelect(booking.status)}

        <!-- Info Box -->
        <div class="bg-blue-50 rounded-xl p-4 border-l-4 border-blue-500">
          <p class="text-sm text-blue-900 flex items-start gap-2">
            <i class="fas fa-info-circle mt-0.5 flex-shrink-0"></i>
            <span>Seat changes are repriced when saved. Any payment difference is handled separately.</span>
          </p>
        </div>
      </div>
    `;
  },

  renderEditField(label, id, type, value, disabled = false, attrs = {}) {
    const disabledClass = disabled
      ? "bg-gray-50 text-gray-500 cursor-not-allowed"
      : "focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500";
    const attrsStr = Object.entries(attrs)
      .filter(([key]) => /^[a-z][a-z0-9-]*$/i.test(key))
      .map(([k, v]) => `${escapeHtml(k)}="${escapeHtml(v)}"`)
      .join(" ");

    return `
      <div>
        <label class="block text-sm font-bold text-gray-700 mb-2">${escapeHtml(label)}</label>
        <input
          id="${escapeHtml(id)}"
          type="${escapeHtml(type)}"
          value="${escapeHtml(value)}"
          ${disabled ? "disabled" : ""}
          ${attrsStr}
          class="w-full px-4 py-3 border-2 border-gray-200 rounded-xl transition-all ${disabledClass}"
        >
      </div>
    `;
  },

  renderEditPerformanceSelect(selectedId) {
    const selectedPerformance = this.performances.find(p => String(p.id) === String(selectedId));
    const performanceTitle = selectedPerformance?.title || "Unknown Performance";

    return `
      <div>
        <label class="block text-sm font-bold text-gray-700 mb-2">
          <i class="fas fa-music mr-1.5 text-indigo-600"></i>Performance
        </label>
        <input
          type="text"
          value="${escapeHtml(performanceTitle)}"
          disabled
          class="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-gray-50 font-semibold text-gray-700 cursor-not-allowed"
        />
        <p class="text-xs text-gray-500 mt-1">
          <i class="fas fa-lock mr-1"></i>Performance cannot be changed
        </p>
      </div>
    `;
  },

  renderEditCustomerSelect(selectedEmail) {
    const selectedUser = this.users.find(u => u.email === selectedEmail);
    const selectedValue = selectedUser ? `${selectedUser.name} (${selectedUser.email})` : "";
    const selectedId = selectedUser?.id || "";

    const datalistOptions = this.users
      .map(u => `<option value="${escapeHtml(u.name)} (${escapeHtml(u.email)})" data-id="${escapeHtml(u.id)}"></option>`)
      .join("");

    return `
      <div>
        <label class="block text-sm font-bold text-gray-700 mb-2">
          <i class="fas fa-user mr-1.5 text-purple-600"></i>Customer
        </label>
        <input
          id="edit-customer-search"
          type="text"
          list="customer-list"
          value="${escapeHtml(selectedValue)}"
          placeholder="Type to search customer..."
          class="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-purple-500 font-semibold transition-all"
        />
        <datalist id="customer-list">
          ${datalistOptions}
        </datalist>
        <input type="hidden" id="edit-customer" value="${escapeHtml(selectedId)}" />
        <p class="text-xs text-gray-500 mt-1">
          <i class="fas fa-search mr-1"></i>Start typing to filter customers
        </p>
      </div>
    `;
  },

  renderEditSeatsField(seats) {
    const seatIds = seats.map((seat) =>
      typeof seat === "string" ? seat : seat.fullId || seat.seatId
    ).filter(Boolean);
    return `
      <div>
        <label class="block text-sm font-bold text-gray-700 mb-2">
          <i class="fas fa-couch mr-1.5 text-pink-600"></i>Selected Seats
        </label>
        <div class="flex gap-3">
          <input
            id="edit-seats"
            type="text"
            value="${escapeHtml(seatIds.join(", "))}"
            class="flex-1 px-4 py-3 border-2 border-gray-200 rounded-xl bg-gray-50 font-mono font-semibold text-gray-700 cursor-not-allowed"
            placeholder="No seats selected"
            readonly
          >
          <button
            id="select-seats-btn"
            type="button"
            class="px-6 py-3 bg-gradient-to-r from-pink-500 to-rose-500 text-white rounded-xl hover:from-pink-600 hover:to-rose-600 focus:ring-2 focus:ring-pink-500 transition-all font-bold shadow-md hover:shadow-lg whitespace-nowrap"
          >
            <i class="fas fa-chair mr-2"></i>Select Seats
          </button>
        </div>
        <p class="text-xs text-gray-500 mt-2 flex items-center gap-1">
          <i class="fas fa-info-circle"></i>
          Select seats to edit the reservation
        </p>
        <p id="edit-seat-error" class="text-sm text-red-700 mt-2" role="status"></p>
        <div id="edit-seat-map" hidden class="overflow-auto max-h-[55vh] mt-3"></div>
      </div>
    `;
  },

  renderEditStatusSelect(selectedStatus) {
    const options = Object.keys(STATUS_CONFIGS.booking)
      .map(
        (status) =>
          `<option value="${status}" ${status === selectedStatus ? "selected" : ""
          }>${getStatusConfig(status, "booking").text}</option>`
      )
      .join("");

    return `
      <div>
        <label class="block text-sm font-bold text-gray-700 mb-2">
          <i class="fas fa-info-circle mr-1.5 text-blue-600"></i>Status
        </label>
        <select id="edit-status" class="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-semibold transition-all">
          ${options}
        </select>
      </div>
    `;
  },

  setupEditBookingHandlers(booking) {
    const search = document.getElementById("edit-customer-search");
    const customer = document.getElementById("edit-customer");
    search.addEventListener("input", () => {
      const matched = this.users.find((user) => `${user.name} (${user.email})` === search.value);
      customer.value = matched?.id || "";
    });

    const button = document.getElementById("select-seats-btn");
    const container = document.getElementById("edit-seat-map");
    const input = document.getElementById("edit-seats");
    const message = document.getElementById("edit-seat-error");
    button.addEventListener("click", async () => {
      button.disabled = true;
      message.textContent = "";
      try {
        const [performance, result] = await Promise.all([
          performanceService.getById(booking.performanceId),
          performanceService.getAvailability(booking.performanceId, booking.showtimeId),
        ]);
        const availability = result?.availability;
        const layout = performance?.venue?.layout || performance?.layout;
        if (!layout || !Array.isArray(availability?.occupiedSeatIds)) {
          throw new Error("Seat map availability could not be verified");
        }
        if (!container.isConnected) {
          return;
        }
        const previous = this.readEditSeats();
        const canonicalIds = new Set(Object.keys(performance.seatMap?.indexMap || {}));
        const selected = new Set(previous.map((id) => {
          const normalized = id.toLowerCase();
          if (canonicalIds.has(normalized)) {
            return normalized;
          }
          const matches = [...canonicalIds].filter((key) => key.endsWith(`-${normalized}`));
          return matches.length === 1 ? matches[0] : normalized;
        }));
        const blocked = performance.seatMap?.blockedSeats?.[booking.showtimeId] || [];
        const reviews = await bookingAPI.getWorkflows(booking.id);
        const excluded = new Set(reviews.data.seatReviews
          .filter((review) => !review.resolvedAt && review.excludedFromOccupancy)
          .map((review) => review.seatId));
        if (!container.isConnected) {
          return;
        }
        const unavailable = new Set(availability.occupiedSeatIds.filter((id) => !selected.has(id) || excluded.has(id)));
        for (const id of blocked) {
          unavailable.add(id.toLowerCase());
        }
        for (const id of excluded) {
          selected.delete(id);
        }
        for (const id of unavailable) {
          selected.delete(id);
        }
        const seatDetails = Object.fromEntries([...unavailable].map((id) => [id, { status: "reserved" }]));
        container.hidden = false;
        container.innerHTML = SeatMap.generateFromLayout(layout, seatDetails, [...selected], true);
        attachSeatTooltipListeners("#edit-seat-map svg");
        container.addEventListener("click", (event) => {
          const element = event.target.closest("g.interactive-seat[data-full-id]");
          const id = element?.dataset.fullId;
          if (!id || unavailable.has(id)) {
            return;
          }
          if (!selected.delete(id)) {
            selected.add(id);
          }
          updateSeatSelectionAppearance(element, selected.has(id));
          input.value = [...selected].join(", ");
          input.dataset.changed = "true";
        });
      } catch {
        message.textContent = "Seat availability could not be loaded. Try again.";
        button.disabled = false;
      }
    });
  },

  readEditSeats() {
    return document.getElementById("edit-seats").value.split(",").map((seat) => seat.trim()).filter(Boolean);
  },

  validateEditBookingForm() {
    const field = document.getElementById("edit-seats");
    const seats = this.readEditSeats();
    if (field.dataset.changed === "true" && !seats.length) {
      Swal.showValidationMessage("Please select at least one seat");
      return false;
    }
    const customer = document.getElementById("edit-customer");
    const search = document.getElementById("edit-customer-search");
    if (!customer.value && search.value !== search.defaultValue) {
      Swal.showValidationMessage("Select a customer from the list");
      return false;
    }
    return {
      status: document.getElementById("edit-status").value,
      ...(customer.value && { userId: customer.value }),
      ...(field.dataset.changed === "true" && { seats }),
    };
  },
};
