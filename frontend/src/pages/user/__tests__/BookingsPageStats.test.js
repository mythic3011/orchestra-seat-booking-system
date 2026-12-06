import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("@services/apiClient.js", () => ({ bookingAPI: {}, handleApiError: vi.fn() }));
vi.mock("@services/bookingService.js", () => ({ bookingService: {} }));
vi.mock("@services/performanceService.js", () => ({ performanceService: {} }));
vi.mock("@utils/core/auth.js", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@utils/reports/invoiceGenerator.js", () => ({ InvoiceGenerator: {} }));
vi.mock("@utils/reports/ticketGenerator.js", () => ({ TicketGenerator: {} }));

import page from "../BookingsPage.js";
import { FormComponents } from "@components/FormComponents.js";

const past = "2020-01-01T12:00:00Z";
const future = "2031-01-01T12:00:00Z";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test.each([
  [past, future, 0, "confirmed", 1],
  [future, past, 0, "confirmed", 0],
  [future, future, undefined, "confirmed", 1],
  [past, future, undefined, "confirmed", 0],
  [future, future, 0, "cancelled", 0],
])("upcoming count uses base date %s, showtime %s, assignment %s and status %s", (date, dateTime, showtimeId, status, expected) => {
  const performance = { id: 7, date, showtimes: [{ id: "0", dateTime }] };
  const instance = { ...page, bookings: [{ performanceId: "7", showtimeId, status }], performanceById: new Map([["7", performance]]) };
  const card = vi.spyOn(FormComponents, "statCard").mockReturnValue("");
  instance.renderStats();
  const upcoming = card.mock.calls.map(([value]) => value).find((value) => value.title === "Upcoming");
  expect(upcoming.value).toBe(expected);
});
