import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { fetchBookingsByShowtime, notify } = vi.hoisted(() => ({
  fetchBookingsByShowtime: vi.fn(), notify: { error: vi.fn(), warning: vi.fn() },
}));
vi.mock("@services/bookingService.js", () => ({ bookingService: { fetchBookingsByShowtime } }));
vi.mock("@utils/ui/notification.js", () => ({ notify }));
const { seatDataMethods } = await import("../seatsManagement/data.js");
let ui;
beforeEach(() => {
  vi.clearAllMocks();
  ui = { html: vi.fn().mockReturnThis(), addClass: vi.fn().mockReturnThis(), removeClass: vi.fn().mockReturnThis() };
  vi.stubGlobal("$", vi.fn(() => ui));
});
afterEach(() => vi.unstubAllGlobals());

const makePage = () => ({
  ...seatDataMethods,
  selectedPerformance: { id: 7, seatMap: {}, showtimes: [{ id: "a" }] },
  selectedShowtime: { id: "a" },
  releaseMainMap: vi.fn(),
  renderSeatMap: vi.fn(), updateStats: vi.fn(), updateURLParams: vi.fn(),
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
