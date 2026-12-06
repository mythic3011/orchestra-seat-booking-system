import dayjs from "dayjs";
import { createEmptyState } from "@components/EmptyState.js";
import { FormComponents } from "@components/FormComponents.js";
import { createTable } from "@components/Table.js";
import { performanceService, userAPI, handleApiError, bookingAPI } from "@services/index.js";
import { ResponseExtractor } from "@services/responseExtractor.js";
import { getDisplayLabel, parseFullId } from "@utils/seatIdHelper.js";
import {
  getStatusBadge,
} from "@utils/status.js";
import { escapeHtml, formatCurrency } from "@utils/utils.js";

export const bookingTableMethods = {
  async loadBookings() {
    try {
      $("#bookingsTable").html(
        "<div class=\"text-center py-12\"><i class=\"fas fa-spinner fa-spin text-4xl text-indigo-600\"></i><p class=\"mt-4 text-gray-600\">Loading bookings...</p></div>"
      );

      const [bookingsResponse, allPerformances, usersResponse] = await Promise.all([
        bookingAPI.getAll(),
        performanceService.getAll(),
        userAPI.getAll(),
      ]);

      this.bookings = ResponseExtractor.extract(bookingsResponse, "bookings");
      this.performances = allPerformances;
      this.users = usersResponse.data?.users || [];
      this.filteredBookings = [...this.bookings];

      this.renderBookingsTable();
      this.updateStatsBar();
    } catch (error) {
      $("#bookingsTable").html(createEmptyState({
        title: "Failed to load bookings",
        message: "Unable to fetch booking data from server",
        icon: "fa-exclamation-circle",
      }));
      handleApiError(error, "Failed to load bookings");
    }
  },

  attachEventListeners() {
    const filterInputs = [
      "#searchBookings",
      "#statusFilter",
      "#performanceFilter",
      "#sortFilter",
      "#openReviewFilter",
      "#dateFrom",
      "#dateTo",
      "#amountFrom",
      "#amountTo",
    ];
    filterInputs.forEach((selector) => {
      $(selector).on(
        selector.includes("search") || selector.includes("amount")
          ? "input"
          : "change",
        () => this.filterBookings()
      );
    });

    $("#clearFilters").on("click", () => this.clearAllFilters());
    $("#exportBookings").on("click", () => this.exportBookings());

    const actionHandlers = {
      ".view-booking-btn": this.viewBooking,
      ".cancel-booking-btn": this.cancelBooking,
      ".confirm-booking-btn": this.confirmBooking,
      ".edit-booking-btn": this.editBooking,
      ".booking-workflows-btn": this.showBookingWorkflows,
      ".refund-booking-btn": this.refundBooking,
      ".email-booking-btn": this.emailBooking,
    };

    $(document).off("click.adminBookingActions");
    Object.entries(actionHandlers).forEach(([selector, handler]) => {
      $(document).on("click.adminBookingActions", selector, (e) => {
        const bookingId = $(e.currentTarget).data("id");
        handler.call(this, bookingId);
      });
    });
  },

  clearAllFilters() {
    $("#searchBookings").val("");
    $("#statusFilter").val("all");
    $("#performanceFilter").val("all");
    $("#sortFilter").val("date-desc");
    $("#openReviewFilter").prop("checked", false);
    $("#dateFrom").val("");
    $("#dateTo").val("");
    $("#amountFrom").val("");
    $("#amountTo").val("");
    this.filterBookings();
  },

  filterBookings() {
    const filters = this.getFilterValues();
    this.filteredBookings = this.bookings.filter((booking) =>
      this.matchesAllFilters(booking, filters)
    );
    this.sortBookings(filters.sortBy);
    this.renderBookingsTable();
    this.updateStatsBar();
  },

  getFilterValues() {
    return {
      searchTerm: $("#searchBookings").val().toLowerCase(),
      statusFilter: $("#statusFilter").val(),
      performanceFilter: $("#performanceFilter").val(),
      sortBy: $("#sortFilter").val(),
      reviewOnly: $("#openReviewFilter").is(":checked"),
      dateFrom: $("#dateFrom").val(),
      dateTo: $("#dateTo").val(),
      amountFrom: parseFloat($("#amountFrom").val()) || 0,
      amountTo: parseFloat($("#amountTo").val()) || Infinity,
    };
  },

  matchesAllFilters(booking, filters) {
    return (
      (!filters.reviewOnly || booking.hasOpenSeatReview || booking.hasOpenPaymentAdjustment) &&
      this.matchesSearch(booking, filters.searchTerm) &&
      this.matchesStatus(booking, filters.statusFilter) &&
      this.matchesPerformance(booking, filters.performanceFilter) &&
      this.matchesDateRange(booking, filters.dateFrom, filters.dateTo) &&
      this.matchesAmountRange(booking, filters.amountFrom, filters.amountTo)
    );
  },

  matchesSearch(booking, searchTerm) {
    if (!searchTerm) {return true;}

    const performance = this.getPerformanceById(booking.performanceId);
    const customer = this.getCustomerData(booking);
    const bookingIdStr = String(
      booking.bookingReference || booking.id
    ).toLowerCase();

    return (
      bookingIdStr.includes(searchTerm) ||
      (performance?.title || "").toLowerCase().includes(searchTerm) ||
      customer.name.toLowerCase().includes(searchTerm) ||
      customer.email.toLowerCase().includes(searchTerm)
    );
  },

  matchesStatus(booking, statusFilter) {
    return statusFilter === "all" || booking.status === statusFilter;
  },

  matchesPerformance(booking, performanceFilter) {
    return (
      performanceFilter === "all" ||
      String(booking.performanceId) === String(performanceFilter)
    );
  },

  matchesDateRange(booking, dateFrom, dateTo) {
    const bookingDate = dayjs(booking.bookingDate || booking.date);
    const matchesFrom =
      !dateFrom || bookingDate.isAfter(dayjs(dateFrom).subtract(1, "day"));
    const matchesTo =
      !dateTo || bookingDate.isBefore(dayjs(dateTo).add(1, "day"));
    return matchesFrom && matchesTo;
  },

  matchesAmountRange(booking, amountFrom, amountTo) {
    const amount = booking.amount || 0;
    return amount >= amountFrom && amount <= amountTo;
  },

  sortBookings(sortBy) {
    const sortFunctions = {
      "date-desc": (a, b) =>
        dayjs(b.bookingDate || b.date).valueOf() -
        dayjs(a.bookingDate || a.date).valueOf(),
      "date-asc": (a, b) =>
        dayjs(a.bookingDate || a.date).valueOf() -
        dayjs(b.bookingDate || b.date).valueOf(),
      "amount-desc": (a, b) => (b.amount || 0) - (a.amount || 0),
      "amount-asc": (a, b) => (a.amount || 0) - (b.amount || 0),
      status: (a, b) => (a.status || "").localeCompare(b.status || ""),
    };

    const sortFn = sortFunctions[sortBy];
    if (sortFn) {
      this.filteredBookings.sort(sortFn);
    }
  },

  renderBookingsTable() {
    const totalRevenue = this.calculateFilteredRevenue();
    const filteredCount = this.filteredBookings.length;
    const totalCount = this.bookings.length;

    const tableHTML = createTable({
      columns: this.getTableColumns(),
      data: this.filteredBookings,
      title: "Bookings List",
      icon: "fa-table",
      subtitle: this.getTableSubtitle(filteredCount, totalCount),
      headerStats: [
        {
          label: "Filtered Revenue",
          value: formatCurrency(totalRevenue),
          colorClass: "text-green-600",
        },
      ],
      rowActions: (booking) => [this.renderBookingActions(booking)],
      emptyState: {
        icon: "fa-clipboard-list",
        title: "No bookings found",
        message: "Try adjusting your filters",
      },
    });

    $("#bookingsTable").html(tableHTML);
  },

  calculateFilteredRevenue() {
    return this.filteredBookings
      .filter((b) => b.status === "confirmed")
      .reduce((sum, b) => sum + (b.amount || b.totalAmount || 0), 0);
  },

  getTableSubtitle(filteredCount, totalCount) {
    const filterBadge =
      filteredCount < totalCount
        ? " <span class=\"px-2 py-1 bg-blue-100 text-blue-700 text-xs rounded-full\">Filtered</span>"
        : "";
    return `Showing <span class="font-semibold text-indigo-600">${filteredCount}</span> of <span class="font-semibold">${totalCount}</span> bookings${filterBadge}`;
  },

  getTableColumns() {
    return [
      {
        label: "Booking Reference",
        key: "id",
        nowrap: true,
        render: (booking) =>
          `<span class="font-mono text-sm font-semibold text-indigo-700">${escapeHtml(booking.bookingReference || booking.id)}</span>`,
      },
      {
        label: "Performance",
        key: "performance",
        render: (booking) => this.renderPerformanceCell(booking),
      },
      {
        label: "Customer",
        key: "customer",
        render: (booking) => this.renderCustomerCell(booking),
      },
      {
        label: "Seats",
        key: "seats",
        nowrap: true,
        render: (booking) => this.renderSeatsCell(booking),
      },
      {
        label: "Amount",
        key: "amount",
        nowrap: true,
        render: (booking) => this.renderAmountCell(booking),
      },
      {
        label: "Date",
        key: "date",
        nowrap: true,
        render: (booking) => this.renderDateCell(booking),
      },
      {
        label: "Status",
        key: "status",
        nowrap: true,
        render: (booking) => this.renderStatusBadge(booking),
      },
    ];
  },

  renderPerformanceCell(booking) {
    const performance = this.getPerformanceById(booking.performanceId);
    const performanceData = this.getPerformanceData(booking, performance);
    return `
      <div class="text-sm font-medium text-gray-900">${escapeHtml(performanceData.title)}</div>
      <div class="text-xs text-gray-500">${escapeHtml(performanceData.venue)}</div>
    `;
  },

  renderCustomerCell(booking) {
    const customer = this.getCustomerData(booking);
    return `
      <div class="text-sm font-medium text-gray-900">${escapeHtml(customer.name)}</div>
      <div class="text-xs text-gray-500">${escapeHtml(customer.email)}</div>
    `;
  },

  renderSeatsCell(booking) {
    const { seatLabels } = this.extractBookingSeats(booking);
    const seatPreview = seatLabels.length > 3
      ? `${seatLabels.slice(0, 3).join(", ")}...`
      : seatLabels.join(", ");

    return `
      <div class="flex flex-col gap-1">
        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 w-fit">
          <i class="fas fa-chair mr-1"></i>
          ${seatLabels.length} seat${seatLabels.length > 1 ? "s" : ""}
        </span>
        ${seatLabels.length > 0 ? `<div class="text-xs text-gray-500 font-mono" title="${escapeHtml(seatLabels.join(", "))}">${escapeHtml(seatPreview)}</div>` : ""}
      </div>
    `;
  },

  renderAmountCell(booking) {
    const { ticketInfo } = this.extractBookingSeats(booking);
    const ticketTypeInfo = ticketInfo
      ? `<div class="text-xs text-gray-500">${escapeHtml(ticketInfo)}</div>`
      : "";
    return `
      <span class="text-sm font-bold text-gray-900">${formatCurrency(
      booking.amount
    )}</span>
      ${ticketTypeInfo}
    `;
  },

  renderDateCell(booking) {
    const date = dayjs(booking.bookingDate || booking.date);
    return `
      <span class="text-sm text-gray-900">${date.format("MMM D, YYYY")}</span>
      <div class="text-xs text-gray-500">${date.format("h:mm A")}</div>
    `;
  },

  renderStatusBadge(booking) {
    const status = booking.status || "pending";
    return getStatusBadge(status, "booking");
  },

  renderBookingActions(booking) {
    const actions = [];

    actions.push(
      this.createActionButton(
        "fa-eye",
        "View Details",
        "indigo",
        booking.id,
        "view-booking-btn"
      )
    );

    actions.push(this.createActionButton(
      "fa-list-check", "Seat and Payment Review", "indigo", booking.id, "booking-workflows-btn"
    ));

    if (booking.status === "pending") {
      actions.push(
        this.createActionButton(
          "fa-check",
          "Confirm Booking",
          "green",
          booking.id,
          "confirm-booking-btn"
        )
      );
    }

    if (booking.status !== "cancelled") {
      actions.push(
        this.createActionButton(
          "fa-edit",
          "Edit Booking",
          "blue",
          booking.id,
          "edit-booking-btn"
        )
      );
      actions.push(
        this.createActionButton(
          "fa-envelope",
          "Send Email",
          "purple",
          booking.id,
          "email-booking-btn"
        )
      );
    }

    if (booking.status === "confirmed") {
      actions.push(
        this.createActionButton(
          "fa-undo",
          "Refund",
          "orange",
          booking.id,
          "refund-booking-btn"
        )
      );
    }

    if (booking.status !== "cancelled") {
      actions.push(
        this.createActionButton(
          "fa-ban",
          "Cancel Booking",
          "red",
          booking.id,
          "cancel-booking-btn"
        )
      );
    }

    return `<div class="flex gap-1.5">${actions.join("")}</div>`;
  },

  createActionButton(icon, tooltip, color, bookingId, className) {
    return FormComponents.actionButton({
      icon,
      tooltip,
      color,
      dataAttributes: { id: escapeHtml(bookingId) },
    }).replace("<button", `<button class="${className}"`);
  },

  getPerformanceById(performanceId) {
    return this.performances.find(
      (p) => String(p.id) === String(performanceId)
    );
  },

  getPerformanceData(booking, performance = null) {
    if (!performance) {
      performance = this.getPerformanceById(booking.performanceId);
    }
    return {
      title: performance?.title || booking.performanceTitle || "Unknown",
      venue:
        performance?.venueName ||
        booking.venueName ||
        performance?.location ||
        performance?.venue ||
        "N/A",
      date: performance?.date || booking.showtime || null,
    };
  },

  getCustomerData(booking) {
    return {
      name: booking.userName || booking.name || "Unknown",
      email: booking.userEmail || booking.email || "N/A",
      phone: booking.userPhone || booking.phone || "",
    };
  },

  extractSeatNumbers(seats) {
    if (!Array.isArray(seats)) {return [];}
    return seats
      .map((s) => {
        if (typeof s === "string") {
          return getDisplayLabel(s);
        }
        return (
          s.displayLabel ||
          s.seatNumber ||
          s.seat ||
          s.id ||
          getDisplayLabel(s.fullId || s.seatId || "")
        );
      })
      .filter((s) => s);
  },

  parseSeatDetails(seat, index) {
    // Handle seatTicket object (new format)
    if (seat.seatId && seat.ticketTypeId) {
      return {
        index: index + 1,
        seatNumber: seat.seatLabel || getDisplayLabel(seat.seatId),
        section: seat.section || "-",
        tier: null,
        ticketType: seat.ticketTypeName || "-",
        price: seat.price ? formatCurrency(seat.price) : "-",
      };
    }

    // Handle string seat ID
    if (typeof seat === "string") {
      const parsed = parseFullId(seat);
      if (parsed) {
        return {
          index: index + 1,
          seatNumber: parsed.displayLabel,
          section: parsed.sectionSlug
            .replace(/-/g, " ")
            .replace(/\b\w/g, (l) => l.toUpperCase()),
          tier: null,
          ticketType: "-",
          price: "-",
        };
      }
      return {
        index: index + 1,
        seatNumber: seat,
        section: "-",
        tier: null,
        ticketType: "-",
        price: "-",
      };
    }

    // Handle old seat object format
    return {
      index: index + 1,
      seatNumber:
        seat.displayLabel ||
        seat.seatNumber ||
        getDisplayLabel(seat.fullId || seat.seatId || ""),
      section: seat.sectionName || seat.section || "-",
      tier: seat.tier || null,
      ticketType:
        typeof seat.ticketType === "object"
          ? seat.ticketType?.name || "-"
          : seat.ticketType || "-",
      price: seat.finalPrice ? formatCurrency(seat.finalPrice) : "-",
    };
  },

  renderSeatDetailRow(seatData) {
    return `
      <tr class="border-b border-gray-200 hover:bg-gray-50">
        <td class="py-2 px-3 text-sm">${seatData.index}</td>
        <td class="py-2 px-3 text-sm font-mono font-semibold text-indigo-700">${escapeHtml(seatData.seatNumber)}</td>
        <td class="py-2 px-3 text-sm">${escapeHtml(seatData.section)}</td>
        <td class="py-2 px-3 text-sm">${escapeHtml(seatData.ticketType)}</td>
        <td class="py-2 px-3 text-sm text-right font-semibold">${seatData.price}</td>
      </tr>
    `;
  },
};
