import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { fetchBookingsByShowtime, getById, notify } = vi.hoisted(() => ({
  fetchBookingsByShowtime: vi.fn(), getById: vi.fn(), notify: { error: vi.fn(), warning: vi.fn() },
}));
vi.mock("@services/bookingService.js", () => ({ bookingService: { fetchBookingsByShowtime } }));
vi.mock("@services/performanceService.js", () => ({ performanceService: { getById } }));
vi.mock("@utils/ui/notification.js", () => ({ notify }));
const { seatDataMethods } = await import("../seatsManagement/data.js");
let ui;
beforeEach(() => {
  vi.clearAllMocks();
  ui = {
    html: vi.fn().mockReturnThis(), addClass: vi.fn().mockReturnThis(), removeClass: vi.fn().mockReturnThis(),
    empty: vi.fn().mockReturnThis(), append: vi.fn().mockReturnThis(),
  };
  vi.stubGlobal("$", vi.fn(() => ui));
});
afterEach(() => vi.unstubAllGlobals());

const makePage = () => ({
  ...seatDataMethods,
  selectedPerformance: { id: 7, seatMap: {}, showtimes: [{ id: "a" }, { id: "b" }] },
  selectedShowtime: { id: "a" },
  releaseMainMap: vi.fn(),
  renderSeatMap: vi.fn(), updateStats: vi.fn(), updateURLParams: vi.fn(),
});

it.each(["resolve", "reject"])("ignores an older booking request that settles with %s", async (settle) => {
  const older = Promise.withResolvers();
  const currentBookings = [];
  fetchBookingsByShowtime.mockReturnValueOnce(older.promise).mockResolvedValueOnce(currentBookings);
  const page = makePage();
  const oldSelection = page.handleShowtimeChange({ target: { value: "0" } });
  await page.handleShowtimeChange({ target: { value: "1" } });
  older[settle](settle === "resolve" ? [] : new Error("Old request failed"));
  await oldSelection;

  expect(page.bookingsData).toBe(currentBookings);
  expect(page.renderSeatMap).toHaveBeenCalledExactlyOnceWith();
  expect(page.updateURLParams).toHaveBeenCalledExactlyOnceWith(7, "b");
  expect(notify.error).not.toHaveBeenCalled();
});

it("keeps the map cleared when bookings arrive after clearing the showtime", async () => {
  const bookings = Promise.withResolvers();
  fetchBookingsByShowtime.mockReturnValueOnce(bookings.promise);
  const page = makePage();
  const loading = page.handleShowtimeChange({ target: { value: "0" } });
  await page.handleShowtimeChange({ target: { value: "" } });
  bookings.resolve([]);
  await loading;

  expect(page.bookingsLoaded).toBe(false);
  expect(page.bookingsLoading).toBe(false);
  expect(page.bookingsData).toBeNull();
  expect(page.renderSeatMap).not.toHaveBeenCalled();
  expect(page.updateURLParams).toHaveBeenCalledExactlyOnceWith(7, null);
});

it("writes an explicit cleared showtime to the query manager", () => {
  const page = makePage();
  page.urlQueryManager = { setParams: vi.fn() };
  seatDataMethods.updateURLParams.call(page, 7, null);
  expect(page.urlQueryManager.setParams).toHaveBeenCalledExactlyOnceWith(
    { performanceId: 7, showtimeId: null }, { silent: true }
  );
});

it("keeps the latest performance when an earlier performance request finishes last", async () => {
  const earlier = Promise.withResolvers();
  const latest = { id: 9, showtimes: [{ dateTime: "2026-12-07T20:00:00Z" }] };
  getById.mockReturnValueOnce(earlier.promise).mockResolvedValueOnce(latest);
  const page = makePage();
  const oldSelection = page.handlePerformanceChange({ target: { value: "8" } });
  expect(page.selectedShowtime).toBeNull();
  await page.handlePerformanceChange({ target: { value: "9" } });
  earlier.resolve({ id: 8, showtimes: [] });
  await oldSelection;

  expect(page.selectedPerformance).toBe(latest);
  expect(page.updateURLParams).toHaveBeenCalledExactlyOnceWith(9, null);
  expect(notify.warning).not.toHaveBeenCalled();
});

it("uses the available fetch method for a successful showtime load", async () => {
  fetchBookingsByShowtime.mockResolvedValue([]);
  const page = makePage();
  await expect(page.loadBookingDataForShowtime()).resolves.toBe(true);
  expect(page.releaseMainMap).toHaveBeenCalledExactlyOnceWith();
  expect(fetchBookingsByShowtime).toHaveBeenCalledExactlyOnceWith(7, "a");
  expect(page.bookingsLoaded).toBe(true);
});

it("keeps actions hidden and skips seat rendering when loading fails", async () => {
  fetchBookingsByShowtime.mockRejectedValue(new Error("Unavailable"));
  const page = makePage();
  await page.handleShowtimeChange({ target: { value: "0" } });
  expect(page.bookingsLoaded).toBe(false);
  expect(page.bookingsLoading).toBe(false);
  expect(page.renderSeatMap).not.toHaveBeenCalled();
  expect(ui.removeClass).not.toHaveBeenCalled();
  expect(notify.error).toHaveBeenCalledWith("Failed to load booking data");
});
