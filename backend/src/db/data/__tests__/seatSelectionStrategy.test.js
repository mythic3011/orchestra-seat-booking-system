import { SeatSelectionStrategy } from "../seatSelectionStrategy.js";

const fixture = (rows, occupied = [], broken = []) => {
  const indexMap = {};
  const sections = rows.map(({ tier = "standard", numbers }, section) => ({
    tier,
    rows: [{ seats: numbers.map((seatNumber) => {
      const seat = { fullId: `section-${section}-${seatNumber}`, seatNumber };
      indexMap[seat.fullId] = seat;
      return seat;
    }) }],
  }));
  return new SeatSelectionStrategy({ sections, indexMap }, occupied, broken);
};

describe("adjacent seed seat selection", () => {
  it("finds a valid group after a numbering gap and sorts input seats", () => {
    const strategy = fixture([{ numbers: [5, 1, 4, 3] }]);
    expect(strategy.findAdjacentSeats(3).map((seat) => seat.seatNumber)).toEqual([3, 4, 5]);
  });

  it("starts a new group after occupied, broken, or permanently unavailable seats", () => {
    const strategy = fixture([{ numbers: [1, 2, 3, 4, 5, 6, 7, 8] }], ["section-0-2"], ["section-0-4"]);
    strategy.seatMap.indexMap["section-0-6"].unavailable = true;
    expect(strategy.findAdjacentSeats(2).map((seat) => seat.seatNumber)).toEqual([7, 8]);
    expect(strategy.findAdjacentSeats(3)).toBeNull();
  });

  it("keeps groups inside a single section and applies the requested tier", () => {
    const strategy = fixture([{ numbers: [1, 2] }, { tier: "vip", numbers: [3, 4] }]);
    expect(strategy.findAdjacentSeats(3)).toBeNull();
    expect(strategy.findAdjacentSeats(2, "vip").map((seat) => seat.fullId)).toEqual(["section-1-3", "section-1-4"]);
  });

  it("does bounded work when a large requested group straddles a numbering gap", () => {
    const size = 1024;
    const strategy = fixture([{ numbers: Array.from({ length: size * 2 }, (_, i) => i + 1 + (i >= size ? 1 : 0)) }]);
    let reads = 0;
    for (const seat of Object.values(strategy.seatMap.indexMap)) {
      const number = seat.seatNumber;
      Object.defineProperty(seat, "seatNumber", { get() { reads++; return number; } });
    }
    expect(strategy.findAdjacentSeats(size + 1)).toBeNull();
    // Count comparisons rather than relying on noisy wall-clock timing.
    expect(reads).toBeLessThan(size * 2 * 32);
  });
});
