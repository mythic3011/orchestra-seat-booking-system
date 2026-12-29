vi.mock("@/store/constants.js", () => ({ constants: { initialize: async () => ({}) } }));
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { tickets, performances, venues, error } = vi.hoisted(() => ({ tickets: vi.fn(), performances: vi.fn(), venues: vi.fn(), error: vi.fn() }));
vi.mock("@services/index.js", () => ({
  performanceAPI: { getAll: performances }, venueAPI: { getAll: venues }, ticketTypeService: { getAll: tickets },
  ResponseExtractor: { extract: (response, key) => response.data[key] }, handleApiError: error,
}));
vi.mock("@components/index.js", () => ({ admin: {} }));
vi.mock("../../../pages/admin/performances/helpers.js", () => ({ performanceHelperMethods: {} }));
vi.mock("../../../pages/admin/performances/showtimeEditor.js", () => ({ showtimeEditorMethods: {} }));
vi.mock("../../../pages/admin/performances/wizard.js", () => ({ performanceWizardMethods: {} }));
vi.mock("../../../pages/admin/performances/details.js", () => ({ performanceDetailMethods: {} }));
import original from "../../../pages/admin/PerformancesPage.js";
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
let page;
const response = data => ({ data: { performances: data } });
const actions = () => {
  document.querySelector("#performancesTable").innerHTML = `<tr><td>
    <button class="action-dropdown-btn">Menu</button><div class="action-dropdown-menu hidden"></div>
    <button class="action-view-btn" data-perf-id="one">View</button>
  </td></tr>`;
};
beforeEach(async () => {
  vi.useFakeTimers(); vi.stubGlobal("$", $);
  tickets.mockReset().mockResolvedValue([]); performances.mockReset().mockResolvedValue(response([])); venues.mockReset().mockResolvedValue({ data: { venues: [] } }); error.mockReset();
  page = { ...original, performanceFilter: null, performances: null, ticketTypes: null, displayPerformances: vi.fn(), viewPerformance: vi.fn(), openQuickCreate: vi.fn() };
  document.body.innerHTML = await page.render();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  page.cleanup(); $(document).off(".testOther");
  vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = "";
  window.history.replaceState({}, "", "/");
});

test("cleanup during ticket loading prevents later catalogue requests", async () => {
  const pending = deferred(); tickets.mockReturnValue(pending.promise);
  const loading = page.afterRender(); page.cleanup(); pending.resolve([]); await loading;
  expect(performances).not.toHaveBeenCalled(); expect(page.ticketTypes).toBeNull();
});
test("cleanup during catalogue loading prevents filter creation and display", async () => {
  const pending = deferred(); performances.mockReturnValue(pending.promise);
  const loading = page.afterRender(); await Promise.resolve(); page.cleanup(); pending.resolve(response([{ id: "old" }])); await loading;
  expect(page.performanceFilter).toBeNull(); expect(page.displayPerformances).not.toHaveBeenCalled();
});
test("newer initialization wins over an older completion", async () => {
  const pending = deferred(); performances.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(response([{ id: "new" }]));
  const old = page.afterRender(); await Promise.resolve(); await page.afterRender(); pending.resolve(response([{ id: "old" }])); await old;
  expect(page.performances).toEqual([{ id: "new" }]);
});
test("replacement table identity invalidates a pending completion", async () => {
  const pending = deferred(); performances.mockReturnValue(pending.promise); const loading = page.afterRender(); await Promise.resolve();
  document.querySelector("#performancesTable").outerHTML = "<tbody id=performancesTable></tbody>";
  pending.resolve(response([])); await loading; expect(page.displayPerformances).not.toHaveBeenCalled();
});
test("late request errors cannot report failure on a departed page", async () => {
  const pending = deferred(); performances.mockReturnValue(pending.promise); const loading = page.afterRender(); await Promise.resolve(); page.cleanup();
  pending.reject(new Error("stale")); await loading; expect(error).not.toHaveBeenCalled(); expect(console.error).not.toHaveBeenCalled();
});
test("reinitialization destroys the preceding filter and ignores retained callbacks", async () => {
  await page.afterRender(); const first = page.performanceFilter; const callback = first.changeCallbacks[0]; const destroy = vi.spyOn(first, "destroy");
  await page.afterRender(); page.displayPerformances.mockClear(); callback({});
  expect(destroy).toHaveBeenCalledTimes(1); expect(page.displayPerformances).not.toHaveBeenCalled();
});
test("missing table starts no requests", async () => {
  document.querySelector("#performancesTable").remove(); await page.afterRender(); expect(tickets).not.toHaveBeenCalled();
});
test("setup preserves unrelated delegated action and add-button handlers", async () => {
  const other = vi.fn(); const add = vi.fn(); $(document).on("click.testOther", ".action-view-btn", other); $("#addPerformanceBtn").on("click.testOther", add);
  await page.afterRender(); actions(); $(".action-view-btn").trigger("click"); $("#addPerformanceBtn").trigger("click");
  expect(other).toHaveBeenCalledTimes(1); expect(add).toHaveBeenCalledTimes(1); expect(page.viewPerformance).toHaveBeenCalledTimes(1);
});
test("cleanup removes retained controls and pending dropdown work", async () => {
  await page.afterRender(); actions(); $(".action-dropdown-btn").trigger("click");
  const view = document.querySelector(".action-view-btn"); const add = document.querySelector("#addPerformanceBtn");
  page.cleanup(); vi.runAllTimers(); view.click(); add.click();
  expect(page.viewPerformance).not.toHaveBeenCalled(); expect(page.openQuickCreate).not.toHaveBeenCalled();
  expect(document.querySelector(".action-dropdown-menu").classList.contains("hidden")).toBe(true);
});
test("ordinary dropdown closes on outside click and actions fire once after repeated setup", async () => {
  await page.afterRender(); page.setupEventListeners(); actions(); $(".action-dropdown-btn").trigger("click"); vi.runAllTimers();
  expect(document.querySelector(".action-dropdown-menu").classList.contains("hidden")).toBe(false);
  document.body.click(); expect(document.querySelector(".action-dropdown-menu").classList.contains("hidden")).toBe(true);
  $(".action-view-btn").trigger("click"); expect(page.viewPerformance).toHaveBeenCalledTimes(1);
});
test("current initialization errors retain error reporting", async () => {
  tickets.mockRejectedValue(new Error("current")); await page.afterRender(); expect(error).toHaveBeenCalledTimes(1);
});

test("list actions ignore matching controls outside their retained page root", async () => {
  await page.afterRender();
  const outside = document.createElement("button"); outside.className = "action-view-btn"; outside.dataset.perfId = "outside";
  document.body.append(outside); outside.click(); expect(page.viewPerformance).not.toHaveBeenCalled();
});
test("all four list actions dispatch the selected performance once", async () => {
  await page.afterRender();
  for (const [action, method] of [["view", "viewPerformance"], ["edit", "editPerformance"], ["duplicate", "duplicatePerformance"], ["delete", "deletePerformance"]]) {
    page[method] = vi.fn();
    document.querySelector("#performancesTable").innerHTML = `<tr><td><button class="action-${action}-btn" data-perf-id="selected">Action</button></td></tr>`;
    document.querySelector(`.action-${action}-btn`).click(); expect(page[method]).toHaveBeenCalledExactlyOnceWith("selected");
  }
});
test("dropdown can toggle closed and scroll-close without removing unrelated listeners", async () => {
  const other = vi.fn(); $(document).on("scroll.testOther", other);
  await page.afterRender(); actions();
  $(".action-dropdown-btn").trigger("click").trigger("click");
  expect(document.querySelector(".action-dropdown-menu").classList.contains("hidden")).toBe(true);
  $(".action-dropdown-btn").trigger("click"); $(document).trigger("scroll");
  expect(document.querySelector(".action-dropdown-menu").classList.contains("hidden")).toBe(true);
  expect(other).toHaveBeenCalledTimes(1);
});
test("cleanup releases only its own legacy page reference", () => {
  window.PerformancesPage = page; page.cleanup(); expect(window.PerformancesPage).toBeUndefined();
  const other = {}; window.PerformancesPage = other; page.cleanup(); expect(window.PerformancesPage).toBe(other);
  delete window.PerformancesPage;
});
