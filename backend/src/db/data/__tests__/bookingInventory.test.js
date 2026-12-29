import { jest } from "@jest/globals";
import { calculatePerformanceAvailability, generateBookings } from "../bookings.js";
import { buildSeatMapFromVenueLayout } from "#utils/seatMapBuilder.js";

const performance = (overrides = {}) => ({
  id: 1, totalSeats: 3, status: "on_sale", showtimes: [{ id: "a" }, { id: "b" }],
  seatMap: { total: 3, indexMap: { "hall-a1": { fullId: "hall-a1" }, "hall-a2": { fullId: "hall-a2" },
    "hall-a3": { fullId: "hall-a3", unavailable: true } } },
  ...overrides,
});

describe("bounded seed booking generation", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());
  const fixture = (id, status, broken = false) => ({
    id, status, title: "Fixture", totalSeats: 1, venueId: 1, date: "2099-01-01T12:00:00Z", showtimes: [],
    seatMap: buildSeatMapFromVenueLayout({ sections: [{ name: "Hall", rows: 1, seatsPerRow: 1 }],
      conditions: { brokenSeats: broken ? ["hall-a1"] : [] } }),
    pricingSections: [{ sectionName: "Hall", tier: "standard", basePrice: 10 }],
  });
  const options = (performances, count = 1) => ({
    count, performances, users: [{ id: "fixture-user", name: "Test", email: "test@example.invalid" }],
    ticketTypes: [{ id: "STANDARD", name: "Standard", discount: 1 }], patterns: { statusDistribution: { confirmed: 100 } },
  });
  it("fails when every candidate is unavailable instead of looping indefinitely", async () => {
    await expect(generateBookings(options([fixture(1, "on_sale", true)]))).rejects.toThrow("Could not generate 1 bookings");
  });
  it("moves past an exhausted preferred performance and preserves unassigned showtime identity", async () => {
    const result = await generateBookings(options([fixture(1, "on_sale", true), fixture(2, "upcoming")]));
    expect(result.bookings).toHaveLength(1);
    expect(result.bookings[0]).toMatchObject({ performanceId: 2, showtimeId: null });
    expect(result.performanceUpdates.find((update) => update.id === 2))
      .toMatchObject({ totalSeats: 1, bookedSeats: 1, availableSeats: 0 });
  });
  it.each([Infinity, -1, 1.5, "2"])("rejects an invalid count %p", async (count) => {
    await expect(generateBookings(options([fixture(1, "on_sale")], count))).rejects.toThrow("Booking count");
  });
});

describe("seed inventory uses runtime inventory rules", () => {
  it("counts seat/showtime pairs and broken seats, with matching numeric/string performance IDs", () => {
    const result = calculatePerformanceAvailability([
      { performanceId: "1", showtimeId: "a", seats: ["hall-a1"], status: "pending", seatCount: 100 },
      { performanceId: 1, showtimeId: "b", seats: ["hall-a1"], status: "confirmed", seatCount: 1 },
      { performanceId: 1, showtimeId: "a", seats: ["hall-a2"], status: "cancelled", seatCount: 1 },
      { performanceId: 1, showtimeId: "b", seats: ["hall-a2"], status: "completed", seatCount: 1 },
    ], [performance()]);
    expect(result).toEqual([{ id: 1, totalSeats: 6, bookedSeats: 2, availableSeats: 2, status: "on_sale" }]);
  });

  it("retains one inventory for a performance without showtimes", () => {
    expect(calculatePerformanceAvailability([
      { performanceId: 1, seats: ["hall-a1"], status: "confirmed" },
    ], [performance({ showtimes: [] })])[0]).toMatchObject({ totalSeats: 3, bookedSeats: 1, availableSeats: 1 });
  });

  it("only marks a performance sold out when all showtimes are full", () => {
    const seats = ["hall-a1", "hall-a2"];
    const first = { performanceId: 1, showtimeId: "a", seats, status: "confirmed" };
    expect(calculatePerformanceAvailability([first], [performance({ status: "sold_out" })])[0])
      .toMatchObject({ status: "on_sale", availableSeats: 2 });
    expect(calculatePerformanceAvailability([first, { ...first, showtimeId: "b" }], [performance()])[0])
      .toMatchObject({ status: "sold_out", availableSeats: 0 });
    expect(calculatePerformanceAvailability([], [performance({ status: "cancelled" })])[0].status).toBe("cancelled");
  });
});
