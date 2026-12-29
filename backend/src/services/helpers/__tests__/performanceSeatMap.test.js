import { prepareSeatMapReplacement, assertShowtimeClaimsRetained } from "../performanceSeatMap.js";

const perf = { showtimes: [{ id: "a" }], seatMap: {
  total: 2, indexMap: { "hall-a1": { fullId: "hall-a1" }, "hall-a2": { fullId: "hall-a2" } },
  blockedSeats: { a: ["hall-a2"] },
} };

describe("seat-map lifecycle invariants", () => {
  it("preserves blocks in an independent map without mutating the template", () => {
    const template = { total: 2, indexMap: perf.seatMap.indexMap };
    const replacement = prepareSeatMapReplacement(perf, template, [], []);
    expect(replacement.blockedSeats).toEqual({ a: ["hall-a2"] });
    replacement.blockedSeats.a.push("hall-a1");
    expect(perf.seatMap.blockedSeats.a).toEqual(["hall-a2"]);
    expect(template.blockedSeats).toBeUndefined();
  });

  it("rejects removal of legacy booking seats, table-only claims, and manual blocks", () => {
    const empty = { total: 0, indexMap: {} };
    expect(() => prepareSeatMapReplacement({ seatMap: perf.seatMap }, empty,
      [{ showtimeId: null, seats: ["hall-a1"] }], [])).toThrow("Cannot remove booked or blocked seats");
    expect(() => prepareSeatMapReplacement({ seatMap: { indexMap: perf.seatMap.indexMap } }, empty,
      [], [{ showtimeKey: "orphan", seatId: "hall-a1" }])).toThrow("Cannot remove booked or blocked seats");
    expect(() => prepareSeatMapReplacement(perf, empty, [], [])).toThrow("Cannot remove booked or blocked seats");
  });

  it("allows unclaimed seats to be removed and honors excluded historical seats", () => {
    expect(prepareSeatMapReplacement({ seatMap: perf.seatMap },
      { indexMap: { "hall-a2": {} }, total: 1 }, [{ seats: ["hall-a1"], seatReviews: [{ seatId: "hall-a1" }] }], []).total).toBe(1);
  });

  it("rejects deletion of showtimes with bookings, table-only claims, or blocks", () => {
    expect(() => assertShowtimeClaimsRetained(perf, [{ id: "b" }], [], [])).toThrow("Cannot remove a showtime");
    expect(() => assertShowtimeClaimsRetained({}, [], [{ showtimeId: "a" }], [])).toThrow("Cannot remove a showtime");
    expect(() => assertShowtimeClaimsRetained({}, [], [], [{ showtimeKey: "a" }])).toThrow("Cannot remove a showtime");
    expect(() => assertShowtimeClaimsRetained({}, [{ id: "b" }], [{ showtimeId: null }], [])).not.toThrow();
  });

  it("permits unclaimed showtime changes and rejects duplicate or missing IDs", () => {
    expect(() => assertShowtimeClaimsRetained({}, [{ id: "b" }], [], [])).not.toThrow();
    expect(() => assertShowtimeClaimsRetained({}, [{ id: "a" }, { id: "a" }], [], [])).toThrow("distinct");
    expect(() => assertShowtimeClaimsRetained({}, [{}], [], [])).toThrow("non-empty");
  });
});
