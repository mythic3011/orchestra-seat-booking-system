import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { getAll, stats, filters } = vi.hoisted(() => ({ getAll: vi.fn(), stats: vi.fn(), filters: [] }));
vi.mock("@services/performanceService.js", () => ({ performanceService: { getAll, getPerformanceStats: stats } }));
vi.mock("@components/booking/PerformanceCard.js", () => ({ PerformanceCard: {} }));
vi.mock("@components/PerformanceFilter.js", () => ({ PerformanceFilter: class {
  constructor() { this.render = vi.fn(); this.destroy = vi.fn(); this.applyFilters = vi.fn(data => data); filters.push(this); }
  onFilterChange(callback) { this.callback = callback; }
} }));
import original from "../../../pages/PerformancesPage.js";
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
let page;
beforeEach(async () => {
  vi.stubGlobal("$", $); getAll.mockReset(); filters.length = 0;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => ({ data: { venues: [] } }) }));
  page = { ...original, performanceFilter: null, performances: null };
  document.body.innerHTML = await page.render();
  vi.spyOn(page, "displayPerformances").mockImplementation(() => {});
  vi.spyOn(page, "renderStatsBar").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { page.cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

test("cleanup prevents a late response from rebuilding the departed page", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise);
  const loading = page.afterRender(); page.cleanup(); pending.resolve([{ id: "old" }]); await loading;
  expect(filters).toHaveLength(0); expect(page.displayPerformances).not.toHaveBeenCalled(); expect(page.performances).toBeNull();
});

test("newer initialization wins when responses finish out of order", async () => {
  const pending = deferred(); getAll.mockReturnValueOnce(pending.promise).mockResolvedValueOnce([{ id: "new" }]);
  const old = page.afterRender(); await page.afterRender(); pending.resolve([{ id: "old" }]); await old;
  expect(page.performances).toEqual([{ id: "new" }]); expect(filters).toHaveLength(1);
});

test("a response cannot initialize a different DOM element reusing the list ID", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise); const old = page.afterRender();
  document.getElementById("performancesList").outerHTML = "<div id=performancesList>replacement</div>";
  pending.resolve([]); await old;
  expect(filters).toHaveLength(0); expect(document.getElementById("performancesList").textContent).toBe("replacement");
});

test("late failure cannot render an error into a replacement page", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise); const old = page.afterRender(); page.cleanup();
  document.getElementById("performancesList").textContent = "replacement";
  pending.reject(new Error("old request failed")); await old;
  expect(document.getElementById("performancesList").textContent).toBe("replacement"); expect(console.error).not.toHaveBeenCalled();
});

test("reinitialization destroys the previous filter and ignores its retained callback", async () => {
  getAll.mockResolvedValue([{ id: "live" }]); await page.afterRender(); const first = filters[0];
  await page.afterRender(); expect(first.destroy).toHaveBeenCalledTimes(1);
  page.displayPerformances.mockClear(); first.callback({}); expect(page.displayPerformances).not.toHaveBeenCalled();
  filters[1].callback({}); expect(page.displayPerformances).toHaveBeenCalledTimes(1);
});

test("view handlers are unique and cleanup detaches them without removing others", async () => {
  getAll.mockResolvedValue([{ id: "live" }]); await page.afterRender(); page.setupEventListeners();
  page.displayPerformances.mockClear(); $("#viewList").trigger("click"); expect(page.displayPerformances).toHaveBeenCalledTimes(1);
  const other = vi.fn(); $("#viewGrid").on("click.other", other); page.cleanup(); page.displayPerformances.mockClear();
  $("#viewGrid").trigger("click"); expect(page.displayPerformances).not.toHaveBeenCalled(); expect(other).toHaveBeenCalledTimes(1);
});

test("ordinary initialization renders data and installs its filter", async () => {
  const data = [{ id: "live" }]; getAll.mockResolvedValue(data); await page.afterRender();
  expect(filters).toHaveLength(1); expect(filters[0].render).toHaveBeenCalledTimes(1);
  expect(page.displayPerformances).toHaveBeenCalledWith(data); expect(document.getElementById("totalCount").textContent).toBe("1");
});

test("a zero on-sale count is not replaced by the catalogue size", () => {
  page.renderStatsBar.mockRestore(); page.performances = [{ id: "sold" }];
  stats.mockReturnValue({ onSale: 0, upcoming: 0, soldOut: 1, priceRange: { display: "Price TBA" } });
  page.renderStatsBar(); const card = document.querySelector("#statsBar > div");
  expect(card.textContent.replace(/\s+/g, " ")).toContain("On Sale 0");
});


test("current request failures keep the visible error state", async () => {
  getAll.mockRejectedValue(new Error("current request failed")); await page.afterRender();
  expect(document.getElementById("performancesList").textContent).toContain("Failed to load performances");
  expect(console.error).toHaveBeenCalledTimes(1);
});

test("initialization without its list element starts no requests", async () => {
  document.getElementById("performancesList").remove(); await page.afterRender();
  expect(getAll).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
});
