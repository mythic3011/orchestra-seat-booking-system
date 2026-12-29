import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@services/apiClient.js", () => ({ apiClient: { get: request } }));
let service; let store;
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = async () => { for (let index = 0; index < 10; index++) { await Promise.resolve(); } };
beforeEach(async () => {
  vi.useFakeTimers(); vi.resetModules(); request.mockReset();
  service = (await import("@services/constantsService.js")).constantsService;
  store = (await import("../../../store/constants.js")).constants;
  vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

test("concurrent service readers settle together without polling timers", async () => {
  const pending = deferred(); request.mockReturnValue(pending.promise);
  const first = service.getAll(); let settled = 0;
  const readers = Array.from({ length: 50 }, () => service.getAll().then(() => settled++));
  expect(request).toHaveBeenCalledTimes(1); expect(vi.getTimerCount()).toBe(0);
  pending.resolve({ seatTiers: { VIP: "vip" } }); await first; await flush();
  expect(settled).toBe(50); await Promise.all(readers);
});
for (const mode of ["service", "store"]) {
  test(`${mode} clear/reload starts a new request instead of joining invalidated work`, async () => {
    const old = deferred(); const fresh = deferred(); request.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const first = mode === "service" ? service.getAll() : store.initialize();
    if (mode === "service") { service.clearCache(); } const next = mode === "service" ? service.getAll() : store.reload();
    expect(request).toHaveBeenCalledTimes(2);
    fresh.resolve({ seatTiers: { CURRENT: "current" } }); await next;
    old.resolve({ seatTiers: { OLD: "old" } }); await first;
    expect(await service.getAll()).toEqual({ seatTiers: { CURRENT: "current" } });
    if (mode === "store") { expect(store.SEAT_TIERS).toEqual({ CURRENT: "current" }); }
  });
}
test("a cleared request cannot repopulate an idle service cache", async () => {
  const old = deferred(); request.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ fresh: true });
  const first = service.getAll(); service.clearCache(); old.resolve({ old: true }); await first;
  expect(service.constants).toBeNull(); expect(await service.getAll()).toEqual({ fresh: true });
});
test("old store success cannot end the loading state of its replacement", async () => {
  const old = deferred(); const fresh = deferred(); request.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
  const first = store.initialize(); const next = store.reload();
  old.resolve({ seatTiers: { OLD: "old" } }); await first;
  expect(store.isLoading()).toBe(true); expect(store.isInitialized()).toBe(false); expect(store.SEAT_TIERS).toEqual({});
  fresh.resolve({ seatTiers: { NEW: "new" } }); await next;
  expect(store.isLoading()).toBe(false); expect(store.SEAT_TIERS).toEqual({ NEW: "new" });
});
test("old failure cannot clear replacement loading state or install fallback data", async () => {
  const old = deferred(); const fresh = deferred(); request.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
  const first = store.initialize(); const rejected = expect(first).rejects.toThrow("old"); const next = store.reload();
  old.reject(new Error("old")); await rejected;
  expect(store.isLoading()).toBe(true); expect(store.SEAT_TIERS).toEqual({}); expect(service.loading).toBe(true); expect(service.error).toBeNull();
  fresh.resolve({ seatTiers: { NEW: "new" } }); await next;
});
test("current service failure reaches all concurrent callers and permits retry", async () => {
  const pending = deferred(); request.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ retry: true });
  const first = service.getAll(); const second = service.getAll(); const errors = Promise.allSettled([first, second]);
  pending.reject(new Error("failed")); await flush();
  expect(vi.getTimerCount()).toBe(0); expect((await errors).map(result => result.status)).toEqual(["rejected", "rejected"]);
  expect(await service.getAll()).toEqual({ retry: true });
});
test("synchronous client failure does not poison subsequent initialization", async () => {
  request.mockImplementationOnce(() => { throw new Error("sync"); }).mockResolvedValueOnce({ retry: true });
  await expect(store.initialize()).rejects.toThrow("sync"); expect(store.isLoading()).toBe(false);
  expect(await store.initialize()).toEqual({ retry: true }); expect(store.isInitialized()).toBe(true);
});
test("ordinary initialized reads reuse data and preserve synchronous getters", async () => {
  request.mockResolvedValue({ seatTiers: { VIP: "vip" }, venueTemplates: ["template"] });
  await store.initialize(); expect(await store.get("venueTemplates")).toEqual(["template"]);
  expect(store.SEAT_TIERS).toEqual({ VIP: "vip" }); expect(store.VENUE_TEMPLATES).toEqual(["template"]); expect(request).toHaveBeenCalledTimes(1);
});

test("concurrent store initialization joins one service read", async () => {
  const pending = deferred(); request.mockReturnValue(pending.promise); const read = vi.spyOn(service, "getAll");
  const first = store.initialize(); const second = store.getAll(); const third = store.get("seatTiers");
  expect(read).toHaveBeenCalledTimes(1); pending.resolve({ seatTiers: { VIP: "vip" } });
  expect(await first).toEqual(await second); expect(await third).toEqual({ VIP: "vip" });
});
test("current store failure preserves its existing default getters and allows retry", async () => {
  request.mockRejectedValueOnce(new Error("current")).mockResolvedValueOnce({ seatTiers: { NEW: "new" } });
  await expect(store.getAll()).rejects.toThrow("current");
  expect(store.isInitialized()).toBe(false); expect(store.isLoading()).toBe(false); expect(store.SEAT_TIERS.VIP).toBe("vip");
  await store.getAll(); expect(store.SEAT_TIERS).toEqual({ NEW: "new" });
});
test("a reader of an invalidated initialization receives its own result", async () => {
  const old = deferred(); const fresh = deferred(); request.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
  const first = store.getAll(); const next = store.reload(); old.resolve({ old: true });
  expect(await first).toEqual({ old: true }); expect(store.isInitialized()).toBe(false);
  fresh.resolve({ fresh: true }); expect(await next).toEqual({ fresh: true });
});

test("constants endpoint raw-object response reaches the store without an invented wrapper", async () => {
  const raw = { systemTicketTypeIds: ["server-system"], seatTiers: { VIP: "vip" } };
  request.mockResolvedValue(raw); expect(await store.initialize()).toEqual(raw);
  expect(store.SYSTEM_TICKET_TYPE_IDS).toEqual(["server-system"]);
});
