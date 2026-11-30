import {
  collectOccupiedSeatIdsFromBookings,
  mergeOccupiedSeatIds,
} from "../occupiedSeats.js";

describe("collectOccupiedSeatIdsFromBookings (UI-1)", () => {
  it("unions seats and seatTickets and lowercases ids", () => {
    const ids = collectOccupiedSeatIdsFromBookings([
      { seats: ["A-1", { fullId: "B-2" }], seatTickets: [{ seatId: "C-3" }] },
      { seats: [{ seatId: "a-1" }], seatTickets: [] },
    ]);
    expect(ids.sort()).toEqual(["a-1", "b-2", "c-3"]);
  });

  it("excludes historical losers even when their seat uses a legacy label", () => {
    const seatMap = {
      indexMap: {
        "stalls-a1": { fullId: "stalls-a1" },
        "stalls-a2": { fullId: "stalls-a2" },
      },
    };
    const booking = {
      seats: ["A1", "A2"],
      seatTickets: [{ seatId: "stalls-a1" }],
      seatReviews: [{ seatId: "stalls-a1" }],
    };
    expect(collectOccupiedSeatIdsFromBookings([booking], seatMap)).toEqual(["stalls-a2"]);
  });

  it("merges occupancy-table ids with booking-derived ids", () => {
    expect(mergeOccupiedSeatIds(["A-1"], ["a-2"]).sort()).toEqual(["a-1", "a-2"]);
  });
});
