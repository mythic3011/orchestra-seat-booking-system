import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { seatMapMethods } from "@pages/admin/performanceDetails/seatMap.js";
import { bookingService } from "@services/bookingService.js";
import { performanceService } from "@services/performanceService.js";

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
const makePage = () => ({
  ...seatMapMethods,
  _currentPerformance: { id: "p1", seatMap: { total: 2 } }, _selectedShowtimeId: "s1",
  _bookingsData: [], _occupiedSeatIds: [], _seatStatusMap: new Map(),
  detectBookingChanges: vi.fn(() => true), updateAffectedSeats: vi.fn(), updateShowtimeStats: vi.fn(),
  closeContextMenu: vi.fn(),
});
const booking = { id: "b1", showtimeId: "s1", status: "confirmed", seats: ["a1"] };
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(performanceService, "getAvailability").mockResolvedValue({ availability: { occupiedSeatIds: [] } });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

test("polling waits for its active request before another tick fetches", async () => {
  const request = deferred();
  const fetch = vi.spyOn(bookingService, "fetchBookingsByPerformance").mockReturnValue(request.promise);
  const page = makePage();
  page.startBookingPolling();
  await vi.advanceTimersByTimeAsync(90000);
  expect(fetch).toHaveBeenCalledTimes(1);
  request.resolve([booking]);
  await vi.advanceTimersByTimeAsync(0);
  expect(page._bookingsData).toEqual([booking]);
  await vi.advanceTimersByTimeAsync(30000);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("a pending poll cannot repopulate state after cleanup", async () => {
  const request = deferred();
  vi.spyOn(bookingService, "fetchBookingsByPerformance").mockReturnValue(request.promise);
  const page = makePage();
  page.startBookingPolling();
  await vi.advanceTimersByTimeAsync(30000);
  page.cleanup();
  request.resolve([booking]);
  await vi.advanceTimersByTimeAsync(0);
  expect(page._bookingsData).toBeNull();
  expect(page._seatStatusMap).toBeNull();
  expect(page.updateAffectedSeats).not.toHaveBeenCalled();
});

test.each(["showtime", "performance", "restart"])("a superseded %s poll response is ignored", async (change) => {
  const request = deferred();
  vi.spyOn(bookingService, "fetchBookingsByPerformance").mockReturnValue(request.promise);
  const page = makePage();
  page.startBookingPolling();
  await vi.advanceTimersByTimeAsync(30000);
  if (change === "showtime") { page._selectedShowtimeId = "s2"; }
  if (change === "performance") { page._currentPerformance = { id: "p2", seatMap: { total: 2 } }; }
  if (change === "restart") { page.startBookingPolling(); }
  request.resolve([booking]);
  await vi.advanceTimersByTimeAsync(0);
  expect(page._bookingsData).toEqual([]);
  expect(page.updateAffectedSeats).not.toHaveBeenCalled();
});

test("a failed poll releases the request guard so a later tick retries", async () => {
  const fetch = vi.spyOn(bookingService, "fetchBookingsByPerformance")
    .mockRejectedValueOnce(new Error("fixture poll failure")).mockResolvedValue([]);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const page = makePage();
  page.startBookingPolling();
  await vi.advanceTimersByTimeAsync(60000);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(page.updateAffectedSeats).toHaveBeenCalledTimes(1);
});

test("unchanged poll data does not update the displayed seats", async () => {
  vi.spyOn(bookingService, "fetchBookingsByPerformance").mockResolvedValue([]);
  const page = makePage();
  page.detectBookingChanges.mockReturnValue(false);
  page.startBookingPolling();
  await vi.advanceTimersByTimeAsync(30000);
  expect(page.updateAffectedSeats).not.toHaveBeenCalled();
});

test("polling marks an occupancy claim when the booking list is unchanged", async () => {
  vi.spyOn(bookingService, "fetchBookingsByPerformance").mockResolvedValue([]);
  performanceService.getAvailability.mockResolvedValue({ availability: { occupiedSeatIds: [" HALL-A9 "] } });
  const page = makePage();
  page.detectBookingChanges.mockReturnValue(false);
  page.startBookingPolling();
  await vi.advanceTimersByTimeAsync(30000);
  expect(page.updateAffectedSeats).toHaveBeenCalledOnce();
  expect(page._occupiedSeatIds).toEqual(["hall-a9"]);
  expect(page._seatStatusMap.get("hall-a9")).toEqual({ status: "booked", booking: null, seatTicket: null });
});
