import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { checkSession, getCurrentUser, clearUser, warning } = vi.hoisted(() => ({ checkSession: vi.fn(), getCurrentUser: vi.fn(), clearUser: vi.fn(), warning: vi.fn() }));
vi.mock("../../core/auth.js", () => ({ checkSession, getCurrentUser, clearUser }));
vi.mock("../../ui/notification.js", () => ({ notify: { warning } }));
import { SessionManager } from "../../core/SessionManager.js";
let manager;
beforeEach(() => { vi.useFakeTimers(); vi.resetAllMocks(); getCurrentUser.mockReturnValue({ id: "user" }); window.history.replaceState({}, "", "/performances"); manager = new SessionManager(); });
afterEach(() => { manager.stopMonitoring(); vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });
test("concurrent validation callers share one session request", async () => {
  let resolve; checkSession.mockImplementation(() => new Promise(done => { resolve = done; }));
  const first = manager.validate(); const second = manager.validate();
  expect(checkSession).toHaveBeenCalledTimes(1);
  resolve({ id: "user" }); expect(await first).toBe(true); expect(await second).toBe(true);
});
test("monitor ticks do not overlap a pending session request", async () => {
  let resolve; checkSession.mockImplementation(() => new Promise(done => { resolve = done; }));
  manager.startMonitoring(); vi.advanceTimersByTime(15 * 60 * 1000);
  expect(checkSession).toHaveBeenCalledTimes(1);
  resolve({ id: "user" }); await manager.validate();
});
test("a settled request permits a fresh validation", async () => {
  checkSession.mockResolvedValue({ id: "user" });
  expect(await manager.validate()).toBe(true); expect(await manager.validate()).toBe(true);
  expect(checkSession).toHaveBeenCalledTimes(2);
});
test("an invalid shared result clears the session once", async () => {
  checkSession.mockResolvedValue(null);
  await Promise.all([manager.validate(), manager.validate()]);
  expect(clearUser).toHaveBeenCalledTimes(1);
});
test("anonymous validation performs no HTTP work", async () => {
  getCurrentUser.mockReturnValue(null);
  expect(await manager.validate()).toBe(true); expect(checkSession).not.toHaveBeenCalled();
});
test("restarting and stopping monitoring owns one interval", () => {
  manager.startMonitoring(); manager.startMonitoring(); expect(vi.getTimerCount()).toBe(1);
  manager.stopMonitoring(); expect(vi.getTimerCount()).toBe(0);
});

test("a failed shared check releases its pending state for retry", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  checkSession.mockRejectedValueOnce(new Error("unavailable"));
  expect(await manager.validate()).toBe(false);
  expect(clearUser).toHaveBeenCalledTimes(1);
  checkSession.mockResolvedValue({ id: "user" });
  expect(await manager.validate()).toBe(true);
  expect(checkSession).toHaveBeenCalledTimes(2);
  log.mockRestore();
});

test("stopping cancels delayed redirect work", () => {
  manager.handleInvalidSession("expired"); expect(vi.getTimerCount()).toBe(1);
  manager.stopMonitoring(); expect(vi.getTimerCount()).toBe(0);
});
test("repeated invalid results own one redirect delay and notice", () => {
  manager.handleInvalidSession("expired"); manager.handleInvalidSession("expired");
  expect(vi.getTimerCount()).toBe(1); expect(warning).toHaveBeenCalledTimes(1);
});
test("stopping invalidates a pending invalid response", async () => {
  let resolve; checkSession.mockImplementation(() => new Promise(done => { resolve = done; }));
  const pending = manager.validate(); manager.stopMonitoring(); resolve(null); await pending;
  expect(clearUser).not.toHaveBeenCalled(); expect(warning).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
});
test("stopping invalidates a pending rejection", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  let reject; checkSession.mockImplementation(() => new Promise((done, fail) => { reject = fail; }));
  const pending = manager.validate(); manager.stopMonitoring(); reject(new Error("old")); await pending;
  expect(clearUser).not.toHaveBeenCalled(); expect(log).not.toHaveBeenCalled();
});
test("stopped validation does not release a newer pending request", async () => {
  const resolvers = []; checkSession.mockImplementation(() => new Promise(done => { resolvers.push(done); }));
  const old = manager.validate(); manager.stopMonitoring(); const fresh = manager.validate();
  expect(checkSession).toHaveBeenCalledTimes(2);
  resolvers[0](null); await old;
  expect(manager.validate()).toBe(fresh);
  resolvers[1]({ id: "user" }); expect(await fresh).toBe(true);
});
