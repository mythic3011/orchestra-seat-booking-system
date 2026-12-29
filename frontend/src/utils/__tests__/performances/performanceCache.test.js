import { afterEach, expect, test, vi } from "vitest";
import { performanceOptimizer, createOptimizedRender } from "../../performance.js";

afterEach(() => performanceOptimizer.clearCache());

test("memoized functions cannot read each other's argument-cache entries", () => {
  const double = vi.fn(value => value * 2); const triple = vi.fn(value => value * 3);
  const a = performanceOptimizer.memoize(double); const b = performanceOptimizer.memoize(triple);
  expect(a(4)).toBe(8); expect(b(4)).toBe(12);
  expect(a(4)).toBe(8); expect(b(4)).toBe(12);
  expect(double).toHaveBeenCalledTimes(1); expect(triple).toHaveBeenCalledTimes(1);
});

test("separate wrappers own their custom-key result even for one original function", () => {
  const fn = vi.fn(value => value);
  const a = performanceOptimizer.memoize(fn, () => "same");
  const b = performanceOptimizer.memoize(fn, () => "same");
  expect(a("first")).toBe("first"); expect(b("second")).toBe("second");
  expect(a("ignored")).toBe("first"); expect(b("ignored")).toBe("second");
  expect(fn).toHaveBeenCalledTimes(2);
});

test("pattern invalidation clears matching entries across wrappers only", () => {
  const first = vi.fn(value => value); const second = vi.fn(value => value);
  const a = performanceOptimizer.memoize(first, value => value);
  const b = performanceOptimizer.memoize(second, value => value);
  for (const read of [a, b]) { read("seat:one"); read("price:one"); }
  performanceOptimizer.clearCache("seat:");
  for (const read of [a, b]) { read("seat:one"); read("price:one"); }
  expect(first).toHaveBeenCalledTimes(3); expect(second).toHaveBeenCalledTimes(3);
});

test("global invalidation resets every memoized wrapper", () => {
  const first = vi.fn(() => "a"); const second = vi.fn(() => "b");
  const a = performanceOptimizer.memoize(first); const b = performanceOptimizer.memoize(second);
  a(); b(); performanceOptimizer.clearCache(); a(); b();
  expect(first).toHaveBeenCalledTimes(2); expect(second).toHaveBeenCalledTimes(2);
});

test("memoization caches undefined and propagates failures without caching them", () => {
  const fn = vi.fn().mockImplementationOnce(() => { throw new Error("calculation failed"); }).mockReturnValue(undefined);
  const read = performanceOptimizer.memoize(fn);
  expect(read).toThrow("calculation failed"); expect(read()).toBeUndefined(); expect(read()).toBeUndefined();
  expect(fn).toHaveBeenCalledTimes(2);
});

test.each([false, 0, "", null, undefined])("optimized rendering caches the falsy value %s", value => {
  const fn = vi.fn(() => value); const render = createOptimizedRender(fn);
  expect(render()).toBe(value); expect(render()).toBe(value);
  expect(fn).toHaveBeenCalledTimes(1);
});

test("removing dependencies invalidates the optimized result", () => {
  const dependencies = ["first"]; const fn = vi.fn().mockReturnValueOnce("old").mockReturnValue("new");
  const render = createOptimizedRender(fn, dependencies);
  expect(render()).toBe("old"); dependencies.pop();
  expect(render()).toBe("new"); expect(render()).toBe("new"); expect(fn).toHaveBeenCalledTimes(2);
});

test("dependency changes invalidate truthy results and render failures can retry", () => {
  const dependencies = [1]; const fn = vi.fn().mockReturnValueOnce("one").mockImplementationOnce(() => { throw new Error("render failed"); }).mockReturnValue("two");
  const render = createOptimizedRender(fn, dependencies);
  expect(render()).toBe("one"); expect(render()).toBe("one"); dependencies[0] = 2;
  expect(render).toThrow("render failed"); expect(render()).toBe("two"); expect(render()).toBe("two");
  expect(fn).toHaveBeenCalledTimes(3);
});
