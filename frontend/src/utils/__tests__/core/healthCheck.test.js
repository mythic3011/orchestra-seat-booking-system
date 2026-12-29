import { afterEach, beforeEach, expect, test, vi } from "vitest";
let health; let fetchMock; let log;
const deferred = () => { let resolve; let reject; const promise = new Promise((done, fail) => { resolve = done; reject = fail; }); return { promise, resolve, reject }; };
const response = name => ({ ok: true, status: 200, json: async () => ({ status: name, services: { database: "healthy" } }) });
beforeEach(async () => {
  vi.useFakeTimers(); vi.resetModules(); vi.spyOn(console, "log").mockImplementation(() => {});
  fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
  health = (await import("../../healthCheck.js")).healthCheck;
  log = vi.spyOn(health, "logHealth").mockImplementation(() => {});
});
afterEach(() => { health.stopMonitoring(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
test("pending manual callers share a request", async () => {
  const pending = deferred(); fetchMock.mockReturnValue(pending.promise);
  const first = health.check(); const second = health.check();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  pending.resolve(response("ok")); expect(await first).toEqual(await second); expect(log).toHaveBeenCalledTimes(1);
});
test("monitor ticks share fetch and JSON work until completion", async () => {
  const body = deferred(); fetchMock.mockResolvedValue({ ok: true, status: 200, json: () => body.promise });
  health.startMonitoring(100); await Promise.resolve(); vi.advanceTimersByTime(500);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  body.resolve({ status: "ok" }); await health.check();
});
test("stopping invalidates a pending response", async () => {
  const pending = deferred(); fetchMock.mockReturnValue(pending.promise);
  const check = health.check(); health.stopMonitoring(); pending.resolve(response("old")); await check;
  expect(health.getLastStatus()).toBeNull(); expect(log).not.toHaveBeenCalled();
});
test("stopping invalidates a pending body", async () => {
  const body = deferred(); fetchMock.mockResolvedValue({ ok: true, status: 200, json: () => body.promise });
  const check = health.check(); await Promise.resolve(); health.stopMonitoring(); body.resolve({ status: "old" }); await check;
  expect(health.getLastStatus()).toBeNull(); expect(log).not.toHaveBeenCalled();
});
test("an old completion cannot replace the restarted monitor status", async () => {
  const old = deferred(); fetchMock.mockReturnValueOnce(old.promise).mockResolvedValue(response("new"));
  const check = health.check(); health.startMonitoring(1000); await health.check();
  old.resolve(response("old")); await check;
  expect(health.getLastStatus().data.status).toBe("new"); expect(log).toHaveBeenCalledTimes(1);
});
test("stopping aborts transport and suppresses its late error", async () => {
  const pending = deferred(); fetchMock.mockReturnValue(pending.promise);
  const check = health.check(); const signal = fetchMock.mock.calls[0][1].signal;
  health.stopMonitoring(); pending.reject(new Error("aborted")); await check;
  expect(signal?.aborted).toBe(true); expect(health.getLastStatus()).toBeNull(); expect(log).not.toHaveBeenCalled();
});
test("current failures remain observable and permit retry", async () => {
  fetchMock.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue(response("recovered"));
  expect(await health.check()).toMatchObject({ success: false, statusCode: 0, error: "unavailable" });
  expect(await health.check()).toMatchObject({ success: true }); expect(fetchMock).toHaveBeenCalledTimes(2);
});
test("database checks retain their public result and monitoring owns one interval", async () => {
  fetchMock.mockResolvedValue(response("ok")); expect(await health.checkDatabase()).toBe(true);
  health.startMonitoring(100); health.startMonitoring(100); expect(vi.getTimerCount()).toBe(1);
  await health.check(); health.stopMonitoring(); expect(vi.getTimerCount()).toBe(0);
});
