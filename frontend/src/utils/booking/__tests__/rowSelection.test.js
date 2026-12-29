import { expect, test } from "vitest";
import { selectRow, selectRowRange } from "../seatUtils.js";

test("row ranges enumerate the seat map once", () => {
  let enumerations = 0;
  const seats = new Proxy({ "main-z1": {}, "main-a1": {}, "main-m1": {} }, {
    ownKeys(target) { enumerations++; return Reflect.ownKeys(target); },
  });
  expect(selectRowRange(seats, null, "A", "Z")).toEqual(["main-a1", "main-m1", "main-z1"]);
  expect(enumerations).toBe(1);
});

test("row ranges preserve row-first order and seat insertion order across sections", () => {
  const seats = Object.freeze({ "balcony-b2": {}, invalid: {}, "main-a3": {}, "main-b1": {}, "main-a1": {}, "main-aa1": {}, "main-c1": {} });
  expect(selectRowRange(seats, null, "A", "B")).toEqual(["main-a3", "main-a1", "balcony-b2", "main-b1"]);
  expect(selectRowRange(seats, null, "a", "b")).toEqual(["main-a3", "main-a1", "balcony-b2", "main-b1"]);
  expect(selectRowRange(seats, null, "B", "B")).toEqual(selectRow(seats, null, "B"));
  expect(Object.keys(seats)).toHaveLength(7);
});

test("empty, missing and reversed row ranges return no seats", () => {
  expect(selectRowRange({}, null, "A", "Z")).toEqual([]);
  expect(selectRowRange({ "main-a1": {} }, null, "B", "C")).toEqual([]);
  expect(selectRowRange({ "main-a1": {} }, null, "Z", "A")).toEqual([]);
});
