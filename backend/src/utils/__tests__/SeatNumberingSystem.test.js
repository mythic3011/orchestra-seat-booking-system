import { SeatNumberingSystem } from "../SeatNumberingSystem.js";

const labels = (seatNumbering, seatsPerRow = 5) => {
  const system = new SeatNumberingSystem({
    sections: [{ rows: 1, seatsPerRow, seatNumbering }],
  });
  return system.enumerateRow(0, 0).map((seat) => seat.label);
};

describe("skipped seat numbers", () => {
  it("does not assign duplicate labels after a skipped number", () => {
    expect(labels({ skipNumbers: [2] })).toEqual(["1", "3", "4", "5", "6"]);
  });

  it("handles unsorted and duplicate consecutive exclusions", () => {
    expect(labels({ skipNumbers: [3, 2, 2] })).toEqual(["1", "4", "5", "6", "7"]);
  });

  it("does not shift labels for exclusions below the starting number", () => {
    expect(labels({ startNumber: 100, skipNumbers: [13, 14] }, 3))
      .toEqual(["100", "101", "102"]);
  });

  it("keeps the same unique labels in right-to-left order", () => {
    expect(labels({ globalDirection: "R_TO_L", skipNumbers: [2] }))
      .toEqual(["6", "5", "4", "3", "1"]);
  });
});
