import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("@services/apiClient.js", () => ({ bookingAPI: {}, handleApiError: vi.fn() }));
vi.mock("@services/bookingService.js", () => ({ bookingService: {} }));
vi.mock("@services/performanceService.js", () => ({ performanceService: {} }));
vi.mock("@utils/core/auth.js", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@utils/reports/invoiceGenerator.js", () => ({ InvoiceGenerator: { downloadAsPDF: vi.fn(), printInvoice: vi.fn() } }));
vi.mock("@utils/reports/ticketGenerator.js", () => ({ TicketGenerator: { downloadAsPDF: vi.fn(), printTicket: vi.fn() } }));
vi.mock("@utils/ui/notification.js", () => ({ notify: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));

import page from "../BookingsPage.js";
import { BookingCard } from "@components/booking/BookingCard.js";
import { InvoiceGenerator } from "@utils/reports/invoiceGenerator.js";
import { TicketGenerator } from "@utils/reports/ticketGenerator.js";
import { getCurrentUser } from "@utils/core/auth.js";
import { notify } from "@utils/ui/notification.js";

const user = { id: 12 };
const showtime = { id: 0, dateTime: "2031-04-10T12:00:00Z" };
const performance = { id: 7, title: "Concert", date: "2027-01-01T12:00:00Z", showtimes: [showtime] };
const base = { id: 1, performanceId: "7", status: "confirmed", seats: ["stalls-a1"] };
let instance;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("$", $);
  getCurrentUser.mockReturnValue(user);
  instance = { ...page, performances: [performance], bookings: [base] };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

for (const [method, generator] of [
  ["downloadTicket", TicketGenerator.downloadAsPDF],
  ["printTicket", TicketGenerator.printTicket],
  ["downloadInvoice", InvoiceGenerator.downloadAsPDF],
  ["printInvoice", InvoiceGenerator.printInvoice],
]) {
  test(`${method} passes showtime zero instead of the performance date`, async () => {
    const booking = { ...base, showtimeId: 0 };
    instance.bookings = [booking];
    await instance[method]("1");
    expect(generator).toHaveBeenCalledExactlyOnceWith(booking, performance, user, showtime);
    expect(notify.success).toHaveBeenCalledTimes(1);
  });

  test(`${method} retains an unassigned legacy booking without selecting a showtime`, async () => {
    await instance[method](1);
    expect(generator).toHaveBeenCalledExactlyOnceWith(base, performance, user, null);
  });

  test(`${method} ignores a booking outside the loaded list`, async () => {
    await instance[method]("missing");
    expect(generator).not.toHaveBeenCalled();
    expect(notify.info).not.toHaveBeenCalled();
  });

  test(`${method} reports generator failure without a success notification`, async () => {
    generator.mockRejectedValue(new Error("fixture generation failure"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await instance[method](1);
    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(notify.success).not.toHaveBeenCalled();
  });
}

test.each([0, "0"])("booking list cards resolve showtime ID %s like document actions", (showtimeId) => {
  const booking = { ...base, showtimeId };
  instance.bookings = [booking];
  instance.filteredBookings = [booking];
  instance.performanceById = new Map([["7", performance]]);
  document.body.innerHTML = "<div id=\"bookingsList\"></div>";
  const card = vi.spyOn(BookingCard, "renderGrid").mockReturnValue("");
  instance.renderBookingsList();
  expect(card).toHaveBeenCalledExactlyOnceWith(booking, performance, showtime);
});
