vi.mock("@/store/constants.js", () => ({ constants: { initialize: async () => ({}) } }));
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { getAll, update, create, remove, success, report } = vi.hoisted(() => ({ getAll: vi.fn(), update: vi.fn(), create: vi.fn(), remove: vi.fn(), success: vi.fn(), report: vi.fn() }));
vi.mock("@services/index.js", () => ({
  performanceAPI: { getAll, update, create, delete: remove }, venueAPI: { getAll: async () => ({ data: { venues: [{ id: 1 }] } }) },
  ticketTypeService: { getAll: async () => [] }, ResponseExtractor: { extract: (response, key) => response.data[key] }, handleApiError: report,
}));
vi.mock("@components/index.js", () => ({ admin: {}, closeModal: vi.fn(), getImageDataURL: async () => null }));
vi.mock("@services/bookingService.js", () => ({ bookingService: { getAll: async () => [] } }));
vi.mock("@utils/ui/notification.js", () => ({ notify: { success } }));
vi.mock("sweetalert2", () => ({ default: { fire: async () => ({ isConfirmed: true }) } }));
vi.mock("../../../pages/admin/performances/showtimeEditor.js", () => ({ showtimeEditorMethods: {} }));
import original from "../../../pages/admin/PerformancesPage.js";
let page;
const old = [{ id: 1, title: "Alpha" }];
const fresh = [{ id: 1, title: "Gamma" }, { id: 2, title: "Beta" }];
const response = data => ({ data: { performances: data } });
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
beforeEach(async () => {
  vi.stubGlobal("$", $); window.history.replaceState({}, "", "/?search=Beta");
  getAll.mockReset().mockResolvedValue(response(old)); update.mockReset().mockResolvedValue({}); create.mockReset().mockResolvedValue({}); remove.mockReset().mockResolvedValue({}); success.mockReset(); report.mockReset();
  page = { ...original, performanceFilter: null, displayPerformances: vi.fn() };
  document.body.innerHTML = await page.render(); await page.afterRender(); page.displayPerformances.mockClear();
  getAll.mockResolvedValue(response(fresh)); vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { page.cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ""; window.history.replaceState({}, "", "/"); });
const form = { venueId: "1", title: "Beta", showtimes: [{ date: "2030-01-01", time: "12:00" }], basePrice: "20" };
const flows = {
  "wizard create": () => page.createPerformanceFromWizard(form),
  "wizard update": () => page.updatePerformanceFromWizard(1, { title: "Beta" }),
  "duplicate": () => page.duplicatePerformance(1),
  "delete": () => page.deletePerformance(1),
  "legacy submit": () => {
    page.currentPerformance = old[0];
    document.body.insertAdjacentHTML("beforeend", "<input id=sponsors value=''>");
    return page.handleSubmit({ preventDefault: vi.fn() });
  },
};
for (const [name, run] of Object.entries(flows)) {
  test(`${name} refreshes the search index and preserves active filters`, async () => {
    await run();
    expect(page.displayPerformances).toHaveBeenCalledTimes(1);
    expect(page.displayPerformances.mock.calls[0][0].map(item => item.id)).toEqual([2]);
    expect(page.performanceFilter.getFilteredResults().map(item => item.id)).toEqual([2]);
    expect(page.performances).toEqual(fresh); expect(report).not.toHaveBeenCalled();
  });
}
test("a mutation completing after a new initialization cannot refresh that new visit", async () => {
  const pending = deferred(); update.mockReturnValue(pending.promise);
  const mutation = page.updatePerformanceFromWizard(1, {}); page.cleanup(); await page.afterRender();
  const requests = getAll.mock.calls.length; page.displayPerformances.mockClear(); pending.resolve({}); await mutation;
  expect(getAll).toHaveBeenCalledTimes(requests); expect(page.displayPerformances).not.toHaveBeenCalled();
});
test("overlapping refreshes keep the newer result and search index", async () => {
  const pending = deferred(); getAll.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(response(fresh));
  const first = page.updatePerformanceFromWizard(1, {}); await Promise.resolve();
  await page.updatePerformanceFromWizard(1, {}); pending.resolve(response(old)); await first;
  expect(page.performances).toEqual(fresh); expect(page.performanceFilter.getFilteredResults().map(item => item.id)).toEqual([2]);
});
test("a refresh completing after cleanup cannot display or update data", async () => {
  const pending = deferred(); getAll.mockReturnValueOnce(pending.promise);
  const mutation = page.updatePerformanceFromWizard(1, {}); await Promise.resolve(); page.cleanup(); pending.resolve(response(fresh)); await mutation;
  expect(page.performances).toEqual(old); expect(page.displayPerformances).not.toHaveBeenCalled();
});
test("current refresh failures still reach the caller error handler", async () => {
  getAll.mockRejectedValue(new Error("current")); await expect(page.updatePerformanceFromWizard(1, {})).rejects.toThrow("current"); expect(report).toHaveBeenCalledTimes(1);
});

test("stale refresh errors after cleanup do not reach the current error handler", async () => {
  const pending = deferred(); getAll.mockReturnValueOnce(pending.promise);
  const mutation = page.updatePerformanceFromWizard(1, {}); await Promise.resolve(); page.cleanup(); pending.reject(new Error("stale")); await mutation;
  expect(report).not.toHaveBeenCalled();
});
test("replacement table invalidates an outstanding refresh", async () => {
  const pending = deferred(); getAll.mockReturnValueOnce(pending.promise);
  const mutation = page.updatePerformanceFromWizard(1, {}); await Promise.resolve();
  document.querySelector("#performancesTable").outerHTML = "<tbody id=performancesTable></tbody>";
  pending.resolve(response(fresh)); await mutation;
  expect(page.performances).toEqual(old); expect(page.displayPerformances).not.toHaveBeenCalled();
});
test("refresh applies the latest filter choice made while loading", async () => {
  const pending = deferred(); getAll.mockReturnValueOnce(pending.promise);
  const mutation = page.updatePerformanceFromWizard(1, {}); await Promise.resolve(); page.performanceFilter.setFilters({ search: "Gamma" });
  pending.resolve(response(fresh)); await mutation;
  expect(page.displayPerformances.mock.calls[0][0].map(item => item.id)).toEqual([1]);
  expect(page.performanceFilter.getFilters().search).toBe("Gamma");
});
