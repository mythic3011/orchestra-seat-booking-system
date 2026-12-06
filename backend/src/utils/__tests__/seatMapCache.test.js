import { buildSeatMapFromVenueLayout } from "../seatMapBuilder.js";

const layout = (name) => ({ sections: [{ name, rows: 2, seatsPerRow: 2,
  horizontalAisles: [{ afterRow: "A", height: 2 }] }] });

it("does not let the first returned map modify the cached layout", () => {
  const input = layout("First map fixture");
  const first = buildSeatMapFromVenueLayout(input);
  const id = Object.keys(first.indexMap)[0];
  first.indexMap[id].unavailable = true;
  first.sections[0].rows[0].seats.pop();
  const second = buildSeatMapFromVenueLayout(input);
  expect(second.indexMap[id].unavailable).toBeUndefined();
  expect(second.sections[0].rows[0].seats).toHaveLength(2);
  expect(second.indexMap[id]).toBe(second.sections[0].rows[0].seats[0]);
});

it("does not let a cache-hit result modify later results", () => {
  const input = layout("Cache hit fixture");
  buildSeatMapFromVenueLayout(input);
  const hit = buildSeatMapFromVenueLayout(input);
  hit.sections[0].horizontalAisles[0].height = 99;
  expect(buildSeatMapFromVenueLayout(input).sections[0].horizontalAisles[0].height).toBe(2);
});

it("detaches cached and returned metadata from the input layout", () => {
  const input = layout("Input mutation fixture");
  const original = globalThis.structuredClone(input);
  const first = buildSeatMapFromVenueLayout(input);
  input.sections[0].horizontalAisles[0].height = 99;
  expect(first.sections[0].horizontalAisles[0].height).toBe(2);
  expect(buildSeatMapFromVenueLayout(original).sections[0].horizontalAisles[0].height).toBe(2);
});
