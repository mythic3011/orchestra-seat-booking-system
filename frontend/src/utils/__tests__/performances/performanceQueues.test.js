import { afterEach, expect, test, vi } from "vitest";
import { performanceOptimizer } from "../../performance.js";

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

test("size flush cancels the earlier deadline before the next batch", () => {
  vi.useFakeTimers();
  const flush = vi.fn();
  const add = performanceOptimizer.createBatcher(flush, { maxSize: 2, maxWait: 100 });
  add("a"); vi.advanceTimersByTime(50); add("b");
  expect(flush.mock.calls).toEqual([[["a", "b"]]]);
  expect(vi.getTimerCount()).toBe(0);
  add("c"); vi.advanceTimersByTime(50);
  expect(flush).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(50);
  expect(flush.mock.calls).toEqual([[["a", "b"]], [["c"]]]);
});

test("size flush detaches the batch before reentrant additions", () => {
  vi.useFakeTimers();
  const seen = [];
  const add = performanceOptimizer.createBatcher(items => {
    seen.push(items);
    if (items.includes("b")) { add("c"); }
  }, { maxSize: 2, maxWait: 100 });
  add("a"); add("b"); vi.advanceTimersByTime(100);
  expect(seen).toEqual([["a", "b"], ["c"]]);
});

test("a throwing size consumer does not retain its delivered batch", () => {
  vi.useFakeTimers();
  const flush = vi.fn().mockImplementationOnce(() => { throw new Error("consumer failed"); });
  const add = performanceOptimizer.createBatcher(flush, { maxSize: 2, maxWait: 100 });
  add("a"); expect(() => add("b")).toThrow("consumer failed");
  expect(vi.getTimerCount()).toBe(0);
  add("c"); vi.advanceTimersByTime(100);
  expect(flush.mock.calls).toEqual([[["a", "b"]], [["c"]]]);
});

test("batch deadline stays anchored to its first item", () => {
  vi.useFakeTimers(); const flush = vi.fn();
  const add = performanceOptimizer.createBatcher(flush, { maxSize: 3, maxWait: 100 });
  add("a"); vi.advanceTimersByTime(90); add("b"); vi.advanceTimersByTime(10);
  expect(flush.mock.calls).toEqual([[["a", "b"]]]);
});

test("debounced update delivery retains reentrant additions", () => {
  vi.useFakeTimers(); const seen = [];
  const add = performanceOptimizer.batchUpdates(items => {
    seen.push(items); if (items.includes("a")) { add("b"); }
  }, 50);
  add("a"); vi.advanceTimersByTime(100);
  expect(seen).toEqual([["a"], ["b"]]);
});

test("a throwing debounced consumer cannot replay its delivered items", () => {
  vi.useFakeTimers();
  const flush = vi.fn().mockImplementationOnce(() => { throw new Error("consumer failed"); });
  const add = performanceOptimizer.batchUpdates(flush, 50);
  add("a"); expect(() => vi.advanceTimersByTime(50)).toThrow("consumer failed");
  add("b"); vi.advanceTimersByTime(50);
  expect(flush.mock.calls).toEqual([[["a"]], [["b"]]]);
});

test("ordinary debounced updates coalesce until quiet", () => {
  vi.useFakeTimers(); const flush = vi.fn(); const add = performanceOptimizer.batchUpdates(flush, 50);
  add("a"); vi.advanceTimersByTime(40); add("b"); vi.advanceTimersByTime(40);
  expect(flush).not.toHaveBeenCalled(); vi.advanceTimersByTime(10);
  expect(flush.mock.calls).toEqual([[["a", "b"]]]);
});

test("concurrent lazy reads share a single initialization", async () => {
  let resolve; const pending = new Promise(done => { resolve = done; });
  const load = vi.fn(() => pending); const read = performanceOptimizer.lazyLoad(load);
  const first = read(); const second = read();
  await Promise.resolve(); expect(load).toHaveBeenCalledTimes(1);
  resolve({ ready: true }); const [a, b] = await Promise.all([first, second]);
  expect(a === b).toBe(true); expect(await read() === a).toBe(true);
  expect(load).toHaveBeenCalledTimes(1);
});

test("concurrent lazy failures share one attempt and a later read retries", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("load failed")).mockResolvedValueOnce("ready");
  const read = performanceOptimizer.lazyLoad(load);
  const settled = await Promise.allSettled([read(), read()]);
  expect(settled.map(result => result.status)).toEqual(["rejected", "rejected"]);
  expect(load).toHaveBeenCalledTimes(1);
  expect(await read()).toBe("ready"); expect(load).toHaveBeenCalledTimes(2);
});

test("synchronous lazy failures remain retryable", async () => {
  const load = vi.fn().mockImplementationOnce(() => { throw new Error("sync failed"); }).mockReturnValueOnce(false);
  const read = performanceOptimizer.lazyLoad(load);
  await expect(read()).rejects.toThrow("sync failed");
  expect(await read()).toBe(false); expect(await read()).toBe(false);
  expect(load).toHaveBeenCalledTimes(2);
});
