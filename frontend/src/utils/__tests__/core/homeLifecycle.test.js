import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { getAll, card } = vi.hoisted(() => ({ getAll: vi.fn(), card: vi.fn(perf => `<article data-performance-id="${perf.id}">${perf.title}</article>`) }));
vi.mock("@services/performanceService.js", () => ({ performanceService: { getAll } }));
vi.mock("@components/booking/PerformanceCard.js", () => ({ PerformanceCard: { renderGridCard: card } }));
import original from "../../../pages/HomePage.js";
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const performance = title => ({ id: title, title });
let page;
beforeEach(async () => {
  vi.stubGlobal("$", $); getAll.mockReset(); card.mockClear(); page = { ...original };
  document.body.innerHTML = await page.render(); vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { page.cleanup?.(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

test("cleanup prevents late featured data from replacing departed content", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise); const loading = page.loadFeaturedPerformances();
  page.cleanup?.(); document.getElementById("featuredPerformances").textContent = "replacement";
  pending.resolve([performance("old")]); await loading;
  expect(document.getElementById("featuredPerformances").textContent).toBe("replacement"); expect(card).not.toHaveBeenCalled();
});

test("the latest featured load wins an out-of-order response", async () => {
  const pending = deferred(); getAll.mockReturnValueOnce(pending.promise).mockResolvedValueOnce([performance("new")]);
  const old = page.loadFeaturedPerformances(); await page.loadFeaturedPerformances(); pending.resolve([performance("old")]); await old;
  expect(document.getElementById("featuredPerformances").textContent).toBe("new");
});

test("a replacement element reusing the ID is not owned by an old load", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise); const loading = page.loadFeaturedPerformances();
  document.getElementById("featuredPerformances").outerHTML = "<div id=featuredPerformances>replacement</div>";
  pending.resolve([]); await loading; expect(document.getElementById("featuredPerformances").textContent).toBe("replacement");
});

test("late featured failures cannot paint a stale error after cleanup", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise); const loading = page.loadFeaturedPerformances();
  page.cleanup?.(); document.getElementById("featuredPerformances").textContent = "replacement";
  pending.reject(new Error("stale failed")); await loading;
  expect(document.getElementById("featuredPerformances").textContent).toBe("replacement"); expect(console.error).not.toHaveBeenCalled();
});

test("afterRender remains pending until featured loading completes", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise); let done = false;
  const loading = page.afterRender().then(() => { done = true; }); await Promise.resolve(); await Promise.resolve();
  expect(done).toBe(false); pending.resolve([]); await loading; expect(done).toBe(true);
});

test("cleanup releases click handlers from retained cards", async () => {
  getAll.mockResolvedValue([performance("live")]); await page.loadFeaturedPerformances();
  const element = document.querySelector("#featuredPerformances article"); expect($.hasData(element)).toBe(true);
  page.cleanup?.(); expect($.hasData(element)).toBe(false);
});

test("featured output excludes sold-out entries and retains the six-card bound", async () => {
  getAll.mockResolvedValue([{ ...performance("sold"), ticketingInfo: { status: "sold_out" } }, ...Array.from({ length: 10 }, (_, index) => performance(String(index)))]);
  await page.loadFeaturedPerformances(); expect(card).toHaveBeenCalledTimes(6);
  expect(document.querySelectorAll("#featuredPerformances article")).toHaveLength(6);
  expect(document.getElementById("featuredPerformances").textContent).toBe("012345");
});

test("current featured errors remain visible", async () => {
  getAll.mockRejectedValue(new Error("current failed")); await page.loadFeaturedPerformances();
  expect(document.getElementById("featuredPerformances").textContent).toContain("Failed to load performances"); expect(console.error).toHaveBeenCalledTimes(1);
});

test("empty featured data keeps its ordinary empty state", async () => {
  getAll.mockResolvedValue([]); await page.loadFeaturedPerformances();
  expect(document.getElementById("featuredPerformances").textContent).toContain("No performances available");
});


test("featured selection stops reading status after six eligible cards", async () => {
  let reads = 0;
  const data = Array.from({ length: 1000 }, (_, id) => ({ id, title: String(id), get ticketingInfo() { reads++; return { status: "on_sale" }; } }));
  getAll.mockResolvedValue(data); await page.loadFeaturedPerformances(); expect(reads).toBe(6);
});

test("missing featured container starts no request", async () => {
  document.getElementById("featuredPerformances").remove(); await page.loadFeaturedPerformances(); expect(getAll).not.toHaveBeenCalled();
});
