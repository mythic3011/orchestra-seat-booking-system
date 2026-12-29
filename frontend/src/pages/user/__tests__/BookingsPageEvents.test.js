import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("@services/apiClient.js", () => ({ bookingAPI: {}, handleApiError: vi.fn() }));
vi.mock("@services/bookingService.js", () => ({ bookingService: {} }));
vi.mock("@services/performanceService.js", () => ({ performanceService: {} }));
vi.mock("@utils/core/auth.js", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@utils/reports/invoiceGenerator.js", () => ({ InvoiceGenerator: {} }));
vi.mock("@utils/reports/ticketGenerator.js", () => ({ TicketGenerator: {} }));
vi.mock("@utils/calendar.js", () => ({ downloadBookingCalendar: vi.fn() }));
vi.mock("@utils/ui/notification.js", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

import page from "../BookingsPage.js";
import { downloadBookingCalendar } from "@utils/calendar.js";

let instance;
beforeEach(() => {
  vi.stubGlobal("$", $);
  vi.clearAllMocks();
  instance = { ...page, filterBookings: vi.fn(), viewBooking: vi.fn(), cancelBooking: vi.fn() };
  document.body.innerHTML = `<input id="searchBookings"><select id="statusFilter"><option value="all">All</option></select>
    <button class="view-booking-btn" data-id="b1">View</button>
    <button class="cancel-booking-btn" data-id="b1">Cancel</button>
    <button class="add-to-calendar-btn" data-booking-id="b1" data-title="Concert" data-date="2099-01-01" data-venue="Hall">Calendar</button>`;
});

afterEach(() => {
  $(document).off();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

test("repeated attachment runs calendar and booking actions once per click", () => {
  instance.attachEventListeners();
  instance.attachEventListeners();
  $(".view-booking-btn").trigger("click");
  $(".cancel-booking-btn").trigger("click");
  $(".add-to-calendar-btn").trigger("click");
  $("#searchBookings").trigger("input");
  expect(instance.viewBooking).toHaveBeenCalledExactlyOnceWith("b1");
  expect(instance.cancelBooking).toHaveBeenCalledExactlyOnceWith("b1");
  expect(instance.filterBookings).toHaveBeenCalledTimes(1);
  expect(downloadBookingCalendar).toHaveBeenCalledExactlyOnceWith({ id: "b1", performanceTitle: "Concert", performanceDate: "2099-01-01", venueName: "Hall" });
});

test("cleanup releases page handlers while preserving unrelated document and local handlers", () => {
  const observer = vi.fn();
  const localObserver = vi.fn();
  $(document).on("click.otherPage", ".view-booking-btn", observer);
  $("#searchBookings").on("input.otherPage", localObserver);
  instance.attachEventListeners();
  instance.cleanup();
  instance.cleanup();
  $(".view-booking-btn").trigger("click");
  $(".cancel-booking-btn").trigger("click");
  $(".add-to-calendar-btn").trigger("click");
  $("#searchBookings").trigger("input");
  expect(instance.viewBooking).not.toHaveBeenCalled();
  expect(instance.cancelBooking).not.toHaveBeenCalled();
  expect(instance.filterBookings).not.toHaveBeenCalled();
  expect(downloadBookingCalendar).not.toHaveBeenCalled();
  expect(observer).toHaveBeenCalledTimes(1);
  expect(localObserver).toHaveBeenCalledTimes(1);
});

test("a later mount can bind actions again after cleanup", () => {
  instance.attachEventListeners();
  instance.cleanup();
  instance.attachEventListeners();
  $(".view-booking-btn").trigger("click");
  $(".add-to-calendar-btn").trigger("click");
  expect(instance.viewBooking).toHaveBeenCalledTimes(1);
  expect(downloadBookingCalendar).toHaveBeenCalledTimes(1);
});
