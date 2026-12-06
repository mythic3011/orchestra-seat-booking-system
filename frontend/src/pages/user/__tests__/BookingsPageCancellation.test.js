import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("@services/apiClient.js", () => ({ bookingAPI: { cancel: vi.fn() }, handleApiError: vi.fn() }));
vi.mock("@services/bookingService.js", () => ({ bookingService: { filterAndSearch: vi.fn() } }));
vi.mock("@services/performanceService.js", () => ({ performanceService: {} }));
vi.mock("@utils/core/auth.js", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@utils/reports/invoiceGenerator.js", () => ({ InvoiceGenerator: {} }));
vi.mock("@utils/reports/ticketGenerator.js", () => ({ TicketGenerator: {} }));
vi.mock("@utils/ui/notification.js", () => ({ notify: { success: vi.fn() } }));

import Swal from "sweetalert2";
import page from "../BookingsPage.js";
import { FormComponents } from "@components/FormComponents.js";
import { bookingAPI, handleApiError } from "@services/apiClient.js";
import { bookingService } from "@services/bookingService.js";
import { notify } from "@utils/ui/notification.js";
import { formatCurrency } from "@utils/utils.js";

let instance;
let booking;
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("$", $);
  booking = { id: "b1", performanceId: 7, status: "confirmed", amount: 40, seats: ["stalls-a1"] };
  const performance = { id: 7, title: "Concert", date: "2099-01-01T12:00:00Z" };
  instance = { ...page, bookings: [booking], filteredBookings: [booking], performances: [performance], performanceById: new Map([["7", performance]]) };
  bookingService.filterAndSearch.mockImplementation((records) => records);
  vi.spyOn(FormComponents, "statCard").mockImplementation(({ title, value }) => `<p data-stat="${title}">${value}</p>`);
  document.body.innerHTML = `<main>${instance.renderStats()}<input id="searchBookings"><div id="bookingsList"></div></main>`;
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stat(title) {
  return document.querySelector(`[data-stat="${title}"]`).textContent;
}

test("successful cancellation updates the list and all summary values", async () => {
  Swal.fire.mockResolvedValue({ isConfirmed: true });
  expect(stat("Confirmed")).toBe("1");
  expect(stat("Total Spent")).toBe(formatCurrency(40));
  await instance.cancelBooking("b1");
  expect(bookingAPI.cancel).toHaveBeenCalledExactlyOnceWith("b1");
  expect(booking.status).toBe("cancelled");
  expect(document.querySelector("#bookingsList").textContent).toContain("CANCELLED");
  expect(stat("Total Bookings")).toBe("1");
  expect(stat("Confirmed")).toBe("0");
  expect(stat("Upcoming")).toBe("0");
  expect(stat("Total Spent")).toBe(formatCurrency(0));
});

test("confirmation keeps a booking ID as literal text", async () => {
  const id = "<img data-injected src=x> & \"reference\"";
  booking.id = id;
  Swal.fire.mockResolvedValue({ isConfirmed: false });
  await instance.cancelBooking(id);
  const dialog = document.createElement("div");
  dialog.innerHTML = Swal.fire.mock.calls[0][0].html;
  expect(dialog.querySelector("img, [data-injected], script")).toBeNull();
  expect(dialog.querySelector("strong").textContent).toBe(id);
  expect(bookingAPI.cancel).not.toHaveBeenCalled();
});

test("declining confirmation preserves booking data and summary values", async () => {
  Swal.fire.mockResolvedValue({ isConfirmed: false });
  await instance.cancelBooking("b1");
  expect(bookingAPI.cancel).not.toHaveBeenCalled();
  expect(booking.status).toBe("confirmed");
  expect(stat("Confirmed")).toBe("1");
  expect(notify.success).not.toHaveBeenCalled();
});

test("a rejected API cancellation preserves the displayed state and reports the failure", async () => {
  const failure = new Error("fixture cancellation failure");
  Swal.fire.mockResolvedValue({ isConfirmed: true });
  bookingAPI.cancel.mockRejectedValue(failure);
  await instance.cancelBooking("b1");
  expect(booking.status).toBe("confirmed");
  expect(stat("Confirmed")).toBe("1");
  expect(stat("Total Spent")).toBe(formatCurrency(40));
  expect(handleApiError).toHaveBeenCalledExactlyOnceWith(failure, "Failed to cancel booking");
  expect(notify.success).not.toHaveBeenCalled();
});
