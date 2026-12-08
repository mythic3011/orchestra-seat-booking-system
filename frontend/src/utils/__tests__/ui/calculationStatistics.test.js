import { expect, test } from "vitest";
import { calculationService } from "../../calculations.js";

test("statistics handles datasets larger than the engine argument limit", () => {
  const values = Object.freeze(Array.from({ length: 1000000 }, (_, index) => 500000 - index));
  expect(calculationService.calculateStatistics(values)).toEqual({
    count: 1000000,
    sum: 500000,
    average: 0.5,
    min: -499999,
    max: 500000,
    median: 0.5,
  });
  expect(values[0]).toBe(500000);
  expect(values.at(-1)).toBe(-499999);
});

test("statistics retains filtering, odd median and empty results", () => {
  expect(calculationService.calculateStatistics(Object.freeze([9, "4", null, NaN, -2, 5]))).toEqual({
    count: 3, sum: 12, average: 4, min: -2, max: 9, median: 5,
  });
  for (const values of [undefined, [], [NaN, "4", null]]) {
    expect(calculationService.calculateStatistics(values)).toEqual({
      count: 0, sum: 0, average: 0, min: 0, max: 0, median: 0,
    });
  }
});

test("statistics retains signed zero extrema and infinite values", () => {
  for (const values of [[0, -0], [-0, 0]]) {
    const result = calculationService.calculateStatistics(values);
    expect(Object.is(result.min, -0)).toBe(true);
    expect(Object.is(result.max, 0)).toBe(true);
  }
  const result = calculationService.calculateStatistics([-Infinity, 1, Infinity]);
  expect(result.min).toBe(-Infinity);
  expect(result.max).toBe(Infinity);
  expect(result.sum).toBeNaN();
  expect(result.median).toBe(1);
});
