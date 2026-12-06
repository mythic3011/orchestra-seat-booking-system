import { beforeEach, expect, test, vi } from "vitest";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("@services/apiClient.js", () => ({ bookingAPI: {}, handleApiError: vi.fn() }));
vi.mock("@services/bookingService.js", () => ({ bookingService: {} }));
vi.mock("@services/performanceService.js", () => ({ performanceService: {} }));
vi.mock("@utils/core/auth.js", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@utils/reports/invoiceGenerator.js", () => ({ InvoiceGenerator: {} }));
vi.mock("@utils/reports/ticketGenerator.js", () => ({ TicketGenerator: {} }));

import Swal from "sweetalert2";
import page from "../BookingsPage.js";
import { formatCurrency } from "@utils/utils.js";

beforeEach(() => vi.clearAllMocks());

const base = { id: "b1", performanceId: 7, status: "confirmed", bookingDate: "2026-01-02T12:00:00Z", amount: 40 };
const performance = { id: 7, title: "Concert", date: "2027-01-01T12:00:00Z", venueName: "Hall" };
const text = "<img data-injected src=x> & \"Guest\"";

function open(booking, perf = performance) {
  const instance = { ...page, bookings: [booking], performances: [perf] };
  instance.viewBooking(booking.id);
  const container = document.createElement("div");
  container.innerHTML = Swal.fire.mock.lastCall[0].html;
  return container;
}

test("current ticket records render their labels, types and individual prices without legacy seats", () => {
  const container = open({ ...base, seatTickets: [
    { seatId: "stalls-a1", seatLabel: "A1", ticketTypeName: "Adult", section: "Stalls", price: 25 },
    { seatId: "stalls-a2", seatLabel: "A2", ticketTypeName: "Student", section: "Stalls", price: 15 },
  ] });
  for (const value of ["2 seats", "A1", "A2", "Adult", "Student", "Stalls", formatCurrency(25), formatCurrency(15)]) {
    expect(container.textContent).toContain(value);
  }
  expect(container.textContent).toContain("Booked: Jan 2, 2026");
});

test("current ticket labels and metadata remain text inside the modal", () => {
  const container = open({ ...base, seatTickets: [
    { seatId: "stalls-a1", seatLabel: text, section: text, tier: text, ticketTypeName: text, price: 40 },
  ] });
  expect(container.querySelector("[data-injected], img, script")).toBeNull();
  expect(container.textContent.split(text)).toHaveLength(5);
});

test("modal escapes references, performance text, conductor and action IDs", () => {
  const id = "b1\" data-injected=\"yes";
  const container = open({ ...base, id, bookingReference: text, seats: ["stalls-a1"] }, {
    ...performance, title: text, venueName: text, conductor: text,
  });
  expect(container.querySelector("[data-injected], img, script")).toBeNull();
  expect(container.textContent.split(text)).toHaveLength(5);
  expect(container.querySelector(".download-ticket-btn-modal").getAttribute("data-id")).toBe(id);
  expect(container.querySelector(".download-invoice-btn").getAttribute("data-id")).toBe(id);
});

test("legacy ticket mappings escape row labels, section, tier and ticket name", () => {
  const container = open({ ...base, seats: ["stalls-a1"], seatTicketTypes: {
    [text]: { name: text, tier: text, section: text, price: 40 },
  } });
  expect(container.querySelector("[data-injected], img, script")).toBeNull();
  expect(container.textContent).toContain(text);
  expect(container.textContent).toContain(formatCurrency(40));
});

test("legacy seat objects render literal labels and ticket names with divided prices", () => {
  const container = open({ ...base, ticketType: text, seats: [
    { fullId: "stalls-a1", displayLabel: text, sectionName: text },
    "stalls-a2",
  ] });
  expect(container.querySelector("[data-injected], img, script")).toBeNull();
  expect(container.textContent).toContain(text);
  expect(container.textContent.split(formatCurrency(20))).toHaveLength(3);
  expect(container.textContent).toContain("A2");
});

test("empty ticket mappings do not hide legacy seats", () => {
  const container = open({ ...base, seats: ["stalls-a1"], seatTicketTypes: {} });
  expect(container.textContent).toContain("1 seat");
  expect(container.textContent).toContain("A1");
});

test("nested venues and a numeric zero showtime ID keep their actual values", () => {
  const container = open({ ...base, seats: [], showtimeId: 0 }, {
    ...performance, venueName: undefined, venue: { name: "Recital Hall" },
    showtimes: [{ id: 0, dateTime: "2031-04-10T12:00:00Z" }],
  });
  expect(container.textContent).toContain("Recital Hall");
  expect(container.textContent).toContain("2031");
  expect(container.textContent).not.toContain("[object Object]");
});

test("current tickets take precedence over stale legacy records", () => {
  const container = open({ ...base, seats: ["old-b1", "old-b2"],
    seatTicketTypes: { "old-b1": { name: "Old ticket", price: 99 } },
    seatTickets: [{ seatId: "stalls-a1", seatLabel: "A1", ticketTypeName: "Adult", price: 40 }],
  });
  expect(container.textContent).toContain("1 seat");
  expect(container.textContent).toContain("A1");
  expect(container.textContent).not.toContain("Old ticket");
});

test("an unknown booking does not open a dialog", () => {
  const instance = { ...page, bookings: [] };
  instance.viewBooking("missing");
  expect(Swal.fire).not.toHaveBeenCalled();
});
