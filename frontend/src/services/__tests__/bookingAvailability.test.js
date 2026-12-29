import { beforeEach, expect, it, vi } from "vitest";

const { getAll, handleApiError } = vi.hoisted(() => ({ getAll: vi.fn(), handleApiError: vi.fn() }));
vi.mock("../apiClient.js", () => ({ bookingAPI: { getAll }, userAPI: {}, handleApiError }));
const { bookingService } = await import("../bookingService.js");

beforeEach(() => vi.clearAllMocks());

it("fetches supported performance filters and includes legacy claims for each showtime", async () => {
  getAll.mockResolvedValue({ success: true, data: { bookings: [
    { id: 1, status: "pending", showtimeId: "a" },
    { id: 2, status: "confirmed", showtimeId: "b" },
    { id: 3, status: "confirmed", showtimeId: null },
    { id: 4, status: "cancelled", showtimeId: "a" },
    { id: 5, status: "completed", showtimeId: "a" },
  ] } });
  expect((await bookingService.fetchBookingsByShowtime(7, "a")).map((b) => b.id)).toEqual([1, 3]);
  expect(getAll).toHaveBeenCalledExactlyOnceWith({ performanceId: 7 });
});

it("preserves a numeric zero showtime ID", async () => {
  getAll.mockResolvedValue({ success: true, data: { bookings: [
    { id: 1, status: "pending", showtimeId: 0 },
    { id: 2, status: "pending", showtimeId: 1 },
  ] } });
  expect((await bookingService.fetchBookingsByShowtime(7, "0")).map((b) => b.id)).toEqual([1]);
});

it("propagates a client failure instead of reporting an empty hall", async () => {
  const error = Object.assign(new Error("Forbidden"), { status: 403 });
  getAll.mockRejectedValue(error);
  await expect(bookingService.fetchBookingsByShowtime(7, "a")).rejects.toBe(error);
  expect(getAll).toHaveBeenCalledTimes(1);
  expect(handleApiError).toHaveBeenCalled();
});

it("retries a server failure and returns the later successful snapshot", async () => {
  getAll.mockRejectedValueOnce(Object.assign(new Error("Unavailable"), { status: 503 }))
    .mockResolvedValue({ success: true, data: { bookings: [] } });
  await expect(bookingService.fetchBookingsByPerformance(7, { maxRetries: 2, retryDelay: 0 })).resolves.toEqual([]);
  expect(getAll).toHaveBeenCalledTimes(2);
});

it("rejects malformed responses and invalid retry counts", async () => {
  getAll.mockResolvedValue({ success: true, data: {} });
  await expect(bookingService.fetchBookingsByPerformance(7, { maxRetries: 1 })).rejects.toThrow("Invalid booking response");
  getAll.mockClear();
  await expect(bookingService.fetchBookingsByPerformance(7, { maxRetries: 0 })).rejects.toThrow("maxRetries");
  expect(getAll).not.toHaveBeenCalled();
});
