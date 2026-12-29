import { describe, expect, it, vi } from "vitest";
import { bookingService } from "@services/bookingService.js";
import { showtimeBookingMethods } from "../showtimeBookings.js";
import { detailsBookingMethods } from "@components/admin/performanceDetailsView/bookings.js";

vi.mock("@services/bookingService.js", () => ({
  bookingService: { fetchBookingsByPerformance: vi.fn() },
}));
vi.mock("@services/index.js", () => ({ performanceAPI: {} }));
vi.mock("@services/performanceService.js", () => ({
  performanceService: { getAvailability: vi.fn(async () => ({ availability: { showtimes: [] } })) },
}));

describe.each([
  ["page", showtimeBookingMethods],
  ["component", detailsBookingMethods],
])("%s booking request lifecycle", (_name, methods) => {
  it.each(["resolve", "reject"])("ignores a late %s after cleanup", async (outcome) => {
    let settle;
    bookingService.fetchBookingsByPerformance.mockImplementationOnce(() => new Promise((resolve, reject) => {
      settle = outcome === "resolve" ? () => resolve([]) : () => reject(new Error("network failure"));
    }));
    const receiver = {
      _currentPerformance: { id: "p-1" },
      _bookingsCache: new Map(),
      _cacheTTL: 30000,
      _bookingsData: null,
      updateShowtimeStats: vi.fn(),
      renderSeatMapContent: vi.fn(),
      renderSeatMapError: vi.fn(),
    };
    const request = methods.loadBookingData.call(receiver);
    receiver._abortController.abort();
    receiver._abortController = null;
    receiver._bookingsLoading = false;
    settle();
    await expect(request).resolves.toBeUndefined();
    expect(receiver._bookingsData).toBeNull();
    expect(receiver._bookingsCache.size).toBe(0);
    expect(receiver.updateShowtimeStats).not.toHaveBeenCalled();
    expect(receiver.renderSeatMapContent).not.toHaveBeenCalled();
    expect(receiver.renderSeatMapError).not.toHaveBeenCalled();
  });
});
