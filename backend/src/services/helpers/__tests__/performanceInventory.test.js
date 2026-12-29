import { describe, expect, it } from "@jest/globals";
import {
  performanceInventory, inventoryForShowtime, withPerformanceInventory, blockedSeatIds,
} from "../performanceInventory.js";

const performance = (overrides = {}) => ({
  totalSeats: 999, // A stale summary is never the hall capacity.
  showtimes: [{ id: "matinee" }, { id: "evening" }],
  seatMap: { total: 3, indexMap: {
    "hall-a1": { fullId: "hall-a1" },
    "hall-a2": { fullId: "hall-a2" },
    "hall-a3": { fullId: "hall-a3" },
  } },
  ...overrides,
});

describe("performance seat inventory", () => {
  it("counts seat/showtime pairs in the summary and physical capacity in each showtime", () => {
    const result = performanceInventory(performance(), [
      { showtimeId: "matinee", seats: ["hall-a1"] },
      { showtimeId: "evening", seats: ["hall-a1", "hall-a2"] },
    ]);
    expect(result).toMatchObject({ totalSeats: 6, bookedSeats: 3, availableSeats: 3, capacityPerShowtime: 3 });
    expect(result.showtimes.map((st) => st.totalSeats)).toEqual([3, 3]);
    expect(result.showtimes.map((st) => st.availableSeats)).toEqual([2, 1]);
    // Recalculation of an already aggregated summary must be idempotent.
    expect(performanceInventory({ ...performance(), totalSeats: 6 }).totalSeats).toBe(6);
  });

  it("unions booking formats, occupancy rows, and unassigned legacy claims", () => {
    const result = performanceInventory(performance(), [
      { showtimeId: null, seats: ["HALL-A1"] },
      { showtimeId: "matinee", seats: ["hall-a2"], seatTickets: [{ seatId: "hall-a2" }] },
    ], [
      { showtimeKey: "", seatId: "hall-a1" },
      { showtimeKey: "matinee", seatId: "hall-a2" },
      { showtimeKey: "evening", seatId: "hall-a3" },
    ]);
    expect(result).toMatchObject({ totalSeats: 6, bookedSeats: 4, availableSeats: 2 });
    expect(result.showtimes.map((st) => st.bookedSeats)).toEqual([2, 2]);
  });

  it("counts distinct blocked seats per showtime without subtracting bookings twice", () => {
    const perf = performance();
    perf.seatMap.indexMap["hall-a3"].unavailable = true;
    perf.seatMap.blockedSeats = { "": ["hall-a2"], matinee: ["HALL-A1", "hall-a1", "hall-a3"] };
    const result = performanceInventory(perf, [{ showtimeId: "matinee", seats: ["hall-a1"] }]);
    expect(result).toMatchObject({ totalSeats: 6, bookedSeats: 1, blockedSeats: 4, availableSeats: 1 });
    expect(blockedSeatIds(perf, "evening").sort()).toEqual(["hall-a2", "hall-a3"]);
  });

  it("honors excluded legacy seat reviews", () => {
    const result = performanceInventory(performance(), [{
      showtimeId: "matinee", seats: ["hall-a1", "hall-a2"], seatReviews: [{ seatId: "hall-a1" }],
    }]);
    expect(result.bookedSeats).toBe(1);
  });

  it("supports numeric showtime IDs and rejects unknown IDs", () => {
    const result = performanceInventory(performance({ showtimes: [{ id: 0 }] }), [
      { showtimeId: "0", seats: ["hall-a1"] },
    ]);
    expect(inventoryForShowtime(result, 0)).toMatchObject({ totalSeats: 3, bookedSeats: 1 });
    expect(() => inventoryForShowtime(result, "missing")).toThrow("Invalid showtime ID");
    expect(inventoryForShowtime(result, null)).toBe(result);
  });

  it("supports records without showtimes or seat maps and zero-capacity halls", () => {
    expect(performanceInventory({ totalSeats: 5 }).totalSeats).toBe(5);
    expect(performanceInventory(performance({ showtimes: [] })).totalSeats).toBe(3);
    expect(performanceInventory({ seatMap: { total: 0 }, showtimes: [{ id: "a" }] }))
      .toMatchObject({ totalSeats: 0, availableSeats: 0, availabilityPercent: 0 });
  });

  it("overrides client-supplied counters and keeps claim IDs out of listing responses", () => {
    const source = performance({ showtimes: [{ id: "a", totalSeats: 100, availableSeats: 100 }] });
    const result = withPerformanceInventory(source, [{ showtimeId: "a", seats: ["hall-a1"] }]);
    expect(result).toMatchObject({ totalSeats: 3, bookedSeats: 1, availableSeats: 2 });
    expect(result.showtimes[0]).toMatchObject({ totalSeats: 3, bookedSeats: 1, availableSeats: 2 });
    expect(result).not.toHaveProperty("occupiedSeatIds");
    expect(result.showtimes[0]).not.toHaveProperty("occupiedSeatIds");
    expect(source.totalSeats).toBe(999);
  });
});
