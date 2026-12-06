import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("@services/bookingService.js", () => ({ bookingService: { getUserBookings: vi.fn() } }));
vi.mock("@services/performanceService.js", () => ({ performanceService: { getAll: vi.fn() } }));
vi.mock("@services/apiClient.js", () => ({ bookingAPI: {}, handleApiError: vi.fn() }));
vi.mock("@utils/core/auth.js", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@utils/reports/invoiceGenerator.js", () => ({ InvoiceGenerator: {} }));
vi.mock("@utils/reports/ticketGenerator.js", () => ({ TicketGenerator: {} }));

import page from "../BookingsPage.js";
import { bookingService } from "@services/bookingService.js";
import { performanceService } from "@services/performanceService.js";
import { handleApiError } from "@services/apiClient.js";
import { getCurrentUser } from "@utils/core/auth.js";

let instance;
const booking = { id: 1, performanceId: 7, status: "confirmed", seats: ["a1"], totalAmount: 25 };
const performance = { id: 7, title: "Evening concert", date: "2099-01-01", venue: { name: "Hall" } };

beforeEach(() => {
  vi.stubGlobal("$", $);
  vi.clearAllMocks();
  getCurrentUser.mockReturnValue({ id: 12 });
  bookingService.getUserBookings.mockResolvedValue([booking]);
  performanceService.getAll.mockResolvedValue([performance]);
  instance = { ...page, bookings: [], performances: [], filteredBookings: [], performanceById: undefined, _bookingsFresh: false };
  vi.spyOn(instance, "attachEventListeners").mockImplementation(() => {});
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount() {
  document.body.innerHTML = await instance.render();
  await instance.afterRender();
}

test("mount displays loaded bookings without fetching them twice", async () => {
  await mount();
  expect(document.querySelector("#bookingsList").textContent).toContain("Evening concert");
  expect(bookingService.getUserBookings).toHaveBeenCalledExactlyOnceWith(12);
  expect(performanceService.getAll).toHaveBeenCalledTimes(1);
  expect(instance.attachEventListeners).toHaveBeenCalledTimes(1);
});

test("anonymous mount clears prior data and shows the empty state without requests", async () => {
  await mount();
  vi.clearAllMocks();
  getCurrentUser.mockReturnValue(null);
  await mount();
  expect(document.querySelector("#bookingsList").textContent).toContain("No bookings yet");
  expect(instance.performances).toEqual([]);
  expect(instance.performanceById.size).toBe(0);
  expect(bookingService.getUserBookings).not.toHaveBeenCalled();
  expect(performanceService.getAll).not.toHaveBeenCalled();
});

test("explicit refresh replaces bookings and the performance lookup together", async () => {
  await mount();
  performanceService.getAll.mockResolvedValue([{ ...performance, title: "Updated concert" }]);
  await instance.refreshBookings();
  expect(document.querySelector("#bookingsList").textContent).toContain("Updated concert");
  expect(document.querySelector("#bookingsList").textContent).not.toContain("Evening concert");
  expect(performanceService.getAll).toHaveBeenCalledTimes(2);
});

test("a failed load clears stale bookings and their lookup without a second attempt on mount", async () => {
  await mount();
  const error = new Error("fixture load failure");
  bookingService.getUserBookings.mockRejectedValue(error);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.clearAllMocks();
  await mount();
  expect(document.querySelector("#bookingsList").textContent).toContain("No bookings yet");
  expect(instance.performances).toEqual([]);
  expect(instance.performanceById.size).toBe(0);
  expect(handleApiError).toHaveBeenCalledExactlyOnceWith(error);
  expect(bookingService.getUserBookings).toHaveBeenCalledTimes(1);
});
