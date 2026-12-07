import { jest, describe, it, expect, beforeEach } from "@jest/globals";
import { Op } from "sequelize";
import { BadRequestError } from "#utils/errors.js";

const Performance = { findByPk: jest.fn(), findAll: jest.fn(), findAndCountAll: jest.fn(), update: jest.fn(), create: jest.fn() };
const Booking = { findAll: jest.fn() };
const SeatOccupancy = { findAll: jest.fn() };
const transaction = { LOCK: { UPDATE: "UPDATE" } };
let afterCommit;
await jest.unstable_mockModule("#models/index.js", () => ({ Performance, Booking, SeatOccupancy, Venue: {} }));
await jest.unstable_mockModule("#config/database.js", () => ({ default: {
  transaction: async (callback) => {
    const result = await callback(transaction);
    if (afterCommit) {await afterCommit();}
    return result;
  },
} }));
await jest.unstable_mockModule("#config/logger.js", () => ({ default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const service = await import("../performanceService.js");

const makePerformance = (overrides = {}) => {
  const performance = {
    id: 1, totalSeats: 3, bookedSeats: 0, availableSeats: 3, status: "on_sale",
    showtimes: [{ id: "a" }, { id: "b" }],
    seatMap: { total: 3, indexMap: {
      "hall-a1": { fullId: "hall-a1" }, "hall-a2": { fullId: "hall-a2" }, "hall-a3": { fullId: "hall-a3" },
    } },
    toJSON() {
      const { toJSON: _json, update: _update, ...data } = this;
      return globalThis.structuredClone(data);
    },
    update: jest.fn(async function (values) { Object.assign(this, values); }),
    ...overrides,
  };
  return performance;
};

beforeEach(() => {
  jest.clearAllMocks();
  afterCommit = null;
  for (let id = 0; id < 510; id++) {service.invalidatePerformanceAvailability(id);}
  Booking.findAll.mockResolvedValue([]);
  SeatOccupancy.findAll.mockResolvedValue([]);
  Performance.findByPk.mockResolvedValue(makePerformance());
});

describe("performance seat pricing for saved catalogs", () => {
  const seat = { sectionName: "Stalls", tier: "standard", rowLabel: "A", seatNumber: 1 };
  const performance = (pricing) => ({ seatMap: { indexMap: { "stalls-a1": seat } }, ...pricing });
  const quote = (pricing, showtime) => service.calculateSeatPrice("stalls-a1", performance(pricing), showtime);

  it("quotes an explicit showtime price after an empty row", () => {
    const showtime = { pricing: { sections: [null, { sectionName: "Stalls", basePrice: 80 }] } };
    expect(quote({ pricingSections: [{ sectionName: "Stalls", basePrice: 70 }] }, showtime)).toBe(80);
  });

  it("prefers the named performance section after an empty row over an earlier tier", () => {
    const pricingSections = [{ tier: "standard", basePrice: 60 }, null, { sectionName: "Stalls", price: "75.00" }];
    expect(quote({ pricingSections })).toBe("75.00");
  });

  it("uses an explicit performance tier price after an empty row", () => {
    expect(quote({ pricingSections: [null, { tier: "standard", basePrice: 60 }] })).toBe(60);
  });

  it("refuses to fall through from an incomplete showtime catalog to a performance price", () => {
    const showtime = { pricing: { sections: [null, { sectionName: "Balcony", basePrice: 90 }] } };
    expect(() => quote({ pricingSections: [{ sectionName: "Stalls", basePrice: 70 }] }, showtime))
      .toThrow(BadRequestError);
  });

  it("refuses to substitute the default amount when the recorded catalog has an empty row", () => {
    expect(() => quote({ pricingSections: [null] })).toThrow(BadRequestError);
  });

  it("keeps the default price when there are no configured prices", () => {
    expect(quote({})).toBe(500);
  });
});

describe("performance inventory service paths", () => {
  it("batches listing claims into two queries for multiple performances", async () => {
    Performance.findAll.mockResolvedValue([makePerformance(), makePerformance({ id: 2 })]);
    Booking.findAll.mockResolvedValue([{ performanceId: 1, showtimeId: "a", seats: ["hall-a1"] }]);
    SeatOccupancy.findAll.mockResolvedValue([{ performanceId: 2, showtimeKey: "b", seatId: "hall-a2" }]);
    const result = await service.getAllPerformances();
    expect(result.performances.map((p) => [p.totalSeats, p.bookedSeats, p.availableSeats]))
      .toEqual([[6, 1, 5], [6, 1, 5]]);
    expect(result.performances[0].showtimes.map((st) => st.totalSeats)).toEqual([3, 3]);
    expect(Booking.findAll).toHaveBeenCalledTimes(1);
    expect(SeatOccupancy.findAll).toHaveBeenCalledTimes(1);
    expect(Booking.findAll.mock.calls[0][0].where.performanceId[Op.in]).toEqual([1, 2]);
  });

  it("uses the same counts in details, filters, summary, and individual availability", async () => {
    Performance.findAll.mockResolvedValue([makePerformance()]);
    Booking.findAll.mockResolvedValue([{ showtimeId: null, seats: ["hall-a1"] }]);
    // Source rows always include their performance ID in real queries.
    Booking.findAll.mockResolvedValue([{ performanceId: 1, showtimeId: null, seats: ["hall-a1"] }]);
    const details = await service.getPerformanceById(1);
    const filtered = await service.filterPerformances();
    const summary = await service.getPerformanceAvailability(1);
    const individual = await service.getPerformanceAvailability(1, "a");
    expect([details, filtered[0], summary].map((item) => [item.totalSeats, item.bookedSeats, item.availableSeats]))
      .toEqual([[6, 2, 4], [6, 2, 4], [6, 2, 4]]);
    expect(individual).toMatchObject({ totalSeats: 3, bookedSeats: 1, availableSeats: 2 });
    expect(Booking.findAll.mock.calls.at(-1)[0].where).not.toHaveProperty("showtimeId");
  });

  it("keeps terminal statuses and persists combined counts on booking updates", async () => {
    const perf = makePerformance({ status: "cancelled" });
    Performance.findByPk.mockResolvedValue(perf);
    await service.updatePerformanceStatusByAvailability(1, { transaction });
    expect(perf.update).toHaveBeenCalledWith({ status: "cancelled", totalSeats: 6, bookedSeats: 0, availableSeats: 6 }, { transaction });
    expect(Booking.findAll.mock.calls[0][0].transaction).toBe(transaction);
    expect(SeatOccupancy.findAll.mock.calls[0][0].transaction).toBe(transaction);
  });

  it("marks sold out only when all showtimes are full, and reopens on cancellation", async () => {
    const perf = makePerformance();
    Performance.findByPk.mockResolvedValue(perf);
    Booking.findAll.mockResolvedValue([{ showtimeId: "a", seats: ["hall-a1", "hall-a2", "hall-a3"] }]);
    await service.updatePerformanceStatusByAvailability(1);
    expect(perf.status).toBe("on_sale");
    Booking.findAll.mockResolvedValue([{ showtimeId: null, seats: ["hall-a1", "hall-a2", "hall-a3"] }]);
    await service.updatePerformanceStatusByAvailability(1);
    expect(perf.status).toBe("sold_out");
    Booking.findAll.mockResolvedValue([]);
    await service.updatePerformanceStatusByAvailability(1);
    expect(perf.status).toBe("on_sale");
    expect(perf.totalSeats).toBe(6);
  });

  it("excludes the current booking from both sources inside the transaction", async () => {
    await service.getPerformanceAvailability(1, "a", { transaction, excludeBookingId: 42 });
    expect(Booking.findAll.mock.calls[0][0].where.id[Op.ne]).toBe(42);
    expect(SeatOccupancy.findAll.mock.calls[0][0].where.bookingId[Op.ne]).toBe(42);
    expect(SeatOccupancy.findAll.mock.calls[0][0].attributes).toContain("showtimeKey");
  });

  it("copies cached objects and distinguishes a showtime named all from the summary", async () => {
    Performance.findByPk.mockResolvedValue(makePerformance({ showtimes: [{ id: "all" }, { id: "b" }] }));
    const first = await service.getPerformanceAvailability(1);
    first.totalSeats = -1;
    first.showtimes[0].availableSeats = -1;
    first.occupiedSeatIds.push("corruption");
    expect(await service.getPerformanceAvailability(1)).toMatchObject({ totalSeats: 6, occupiedSeatIds: [] });
    expect((await service.getPerformanceAvailability(1, "all")).totalSeats).toBe(3);
    expect(Performance.findByPk).toHaveBeenCalledTimes(2);
  });

  it("evicts cache entries at the hard limit even while every entry is fresh", async () => {
    for (let id = 0; id <= 500; id++) {await service.getPerformanceAvailability(id);}
    expect(Performance.findByPk).toHaveBeenCalledTimes(501);
    await service.getPerformanceAvailability(0);
    expect(Performance.findByPk).toHaveBeenCalledTimes(502);
  });

  it("does not cache a stale in-flight read after a mutation invalidates it", async () => {
    let resolveOldSnapshot;
    Performance.findByPk.mockImplementationOnce(() => new Promise((resolve) => { resolveOldSnapshot = resolve; }));
    const staleRead = service.getPerformanceAvailability(1, "a");
    service.invalidatePerformanceAvailability(1);
    const current = makePerformance();
    current.seatMap.blockedSeats = { a: ["hall-a1"] };
    Performance.findByPk.mockResolvedValue(current);
    resolveOldSnapshot(makePerformance());
    expect((await staleRead).availableSeats).toBe(3);
    expect((await service.getPerformanceAvailability(1, "a")).availableSeats).toBe(2);
    expect(Performance.findByPk).toHaveBeenCalledTimes(2);
  });

  it("rejects nonexistent showtimes, malformed batches, and legacy or table-only claims", async () => {
    await expect(service.batchUpdateSeatStatus(1, "unknown", ["hall-a1"], "blocked")).rejects.toThrow("Invalid showtime ID");
    await expect(service.batchUpdateSeatStatus(1, "a", ["hall-a1", null], "blocked")).rejects.toThrow("Invalid seat IDs");
    Booking.findAll.mockResolvedValue([{ showtimeId: null, seats: ["hall-a1"] }]);
    await expect(service.batchUpdateSeatStatus(1, "a", ["hall-a1"], "blocked")).rejects.toThrow("Cannot modify booked seats");
    Booking.findAll.mockResolvedValue([]);
    SeatOccupancy.findAll.mockResolvedValue([{ showtimeKey: "a", seatId: "hall-a2" }]);
    await expect(service.batchUpdateSeatStatus(1, "a", ["hall-a2"], "blocked")).rejects.toThrow("Cannot modify booked seats");
  });

  it("invalidates availability after the blocking transaction commits", async () => {
    const perf = makePerformance();
    Performance.findByPk.mockResolvedValue(perf);
    await service.getPerformanceAvailability(1, "a");
    afterCommit = async () => {
      // Model the cache read that can race with an uncommitted write.
      expect((await service.getPerformanceAvailability(1, "a")).availableSeats).toBe(3);
    };
    await service.batchUpdateSeatStatus(1, "a", ["hall-a1", "HALL-A1"], "blocked");
    expect(Performance.findByPk.mock.calls[1][1]).toMatchObject({ transaction, lock: "UPDATE" });
    expect((await service.getPerformanceAvailability(1, "a")).availableSeats).toBe(2);
    expect(perf.totalSeats).toBe(6);
    expect(perf.availableSeats).toBe(5);
  });
});
