import { buildSeatMapFromVenueLayout } from "../seatMapBuilder.js";

it("retains physical capacity while propagating venue broken seats into both map views", () => {
  const layout = {
    sections: [{ name: "Hall", rows: 1, seatsPerRow: 3, startRow: "A" }],
    conditions: { brokenSeats: ["HALL-A2"] },
  };
  const map = buildSeatMapFromVenueLayout(layout);
  expect(map.total).toBe(3);
  expect(map.indexMap["hall-a2"]).toMatchObject({ unavailable: true, unavailableReason: "broken" });
  expect(map.sections[0].rows[0].seats[1]).toMatchObject({ unavailable: true });
  expect(map.indexMap["hall-a1"].unavailable).toBeFalsy();
});
