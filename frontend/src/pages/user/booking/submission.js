import $ from "jquery";
import page from "page";
import Swal from "sweetalert2";
import { ROUTES } from "@config/routes.js";
import { bookingAPI, handleApiError } from "@services/apiClient.js";
import { ResponseExtractor } from "@services/responseExtractor.js";
import { storage } from "@services/storageService.js";
import { notificationHelpers } from "@services/notificationService.js";
import { SwalColors } from "@utils/colors.js";
import { getDisplayLabel, parseSeatId, extractSection, extractRow } from "@utils/seatIdHelper.js";
import { bookingOutcomeCopy } from "@utils/booking/bookingStatusCopy.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";
import { captureBookingPage } from "./lifecycle.js";

function getCustomerInfo(user, root) {
  if (user) {
    return { id: user.id, name: user.name, email: user.email, phone: user.phone, isGuest: false };
  }
  const $root = $(root);
  const name = $root.find("#guestName").val()?.trim();
  const email = $root.find("#guestEmail").val()?.trim();
  const phone = $root.find("#guestPhone").val()?.trim();
  if (!name || !email || !phone) {
    notify.error("Please fill in all contact information");
    return null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    notify.error("Please enter a valid email address");
    return null;
  }
  return { name, email, phone, isGuest: true };
}

export async function submitBooking(owner) {
  if (owner._submitting) {return;}
  const pageTask = captureBookingPage(owner);
  if (!pageTask.isCurrent()) {return;}
  owner._submitting = true;
  try {
    const user = storage.getUser();
    const userId = user?.id ?? null;
    const performance = owner.performanceData;
    const performanceId = performance.id;
    const performanceTitle = performance.title;
    const showtimeId = owner.selectedShowtimeId;
    const isCurrent = () => pageTask.isCurrent() && owner.performanceData === performance &&
      owner.performanceData.id === performanceId && owner.selectedShowtimeId === showtimeId &&
      (storage.getUser()?.id ?? null) === userId;
    const customerInfo = getCustomerInfo(user, pageTask.root);
    if (!customerInfo) {return;}
    const totalPrice = owner.calculateTotalPrice();
    const seats = [...owner.selectedSeats];
    const seatTickets = seats.map(seatId => {
      const ticket = owner.seatTicketTypes[seatId];
      const parsed = parseSeatId(seatId);
      return {
        seatId,
        seatLabel: getDisplayLabel(seatId),
        ticketTypeId: String(ticket.id),
        ticketTypeName: String(ticket.name),
        price: Number(ticket.price),
        basePrice: Number(ticket.basePrice || ticket.price),
        section: parsed?.section || extractSection(seatId) || "",
        row: parsed?.row || extractRow(seatId) || "",
      };
    });
    const booking = { performanceId, showtimeId, seats, seatTickets, amount: Number(totalPrice), customerInfo };
    const seatBreakdown = seatTickets.map(ticket =>
      `${escapeHtml(ticket.seatId)}: ${escapeHtml(ticket.ticketTypeName)} ($${ticket.price || 0})`
    ).join("<br>");
    const result = await Swal.fire({
      title: "Confirm Booking Request",
      html: `
        <div class="text-left space-y-3">
          <p class="text-gray-700">Submit this booking request? No payment will be collected in this step.</p>
          <div class="bg-gray-100 p-4 rounded-lg space-y-2 text-sm">
            <div class="flex justify-between">
              <span class="text-gray-600">Performance:</span>
              <span class="font-semibold text-gray-900">${escapeHtml(performanceTitle)}</span>
            </div>
            <div class="border-t border-gray-300 pt-2 mt-2">
              <p class="text-gray-600 mb-1">Seats & Tickets:</p>
              <div class="text-xs text-gray-700 space-y-1">
                ${seatBreakdown}
              </div>
            </div>
            <div class="flex justify-between border-t border-gray-300 pt-2 mt-2">
              <span class="text-gray-600 font-semibold">Total:</span>
              <span class="font-semibold text-indigo-600 text-lg">$${escapeHtml(totalPrice)}</span>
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
    if (!result.isConfirmed || !isCurrent()) {return;}
    let createResp;
    try {
      createResp = await bookingAPI.create(booking);
    } catch (error) {
      if (!isCurrent()) {return;}
      console.error("Error creating booking:", error);
      handleApiError(error);
      if (!isCurrent()) {return;}
      await Swal.fire({
        title: "Booking Failed",
        text: "There was an error creating your booking. Please try again.",
        icon: "error",
        confirmButtonColor: SwalColors.danger,
      });
      return;
    }
    if (!isCurrent()) {return;}
    const createdBooking = ResponseExtractor.extractSingle(createResp, "booking") ||
      createResp?.data?.booking || createResp?.booking || createResp;
    const bookingId = createdBooking?.bookingReference || createdBooking?.id || "";
    const outcome = bookingOutcomeCopy(createdBooking || { status: "pending", paymentStatus: "pending" });
    if (user && outcome.notify === "confirmed") {
      const seatInfo = seats.length > 1 ? `${seats.length} seats` : `Seat ${seats[0]}`;
      notificationHelpers.bookingConfirmed(bookingId, performanceTitle, seatInfo);
    }
    if (!isCurrent()) {return;}
    await Swal.fire({
          title: `${outcome.title}`,
          html: `
          <div class="text-center space-y-4">
            <div class="text-6xl text-green-500 mb-4">
              <i class="fas fa-check-circle"></i>
            </div>
            <p class="text-gray-700">${outcome.body}</p>
            <div class="bg-gray-100 p-4 rounded-lg">
              <p class="text-sm text-gray-600">Booking Reference</p>
              <p class="text-xl font-mono font-bold text-gray-900">${escapeHtml(bookingId)}</p>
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
        });
    if (isCurrent()) {page(user ? ROUTES.USER.BOOKINGS : ROUTES.HOME);}
  } finally {
    owner._submitting = false;
  }
}
