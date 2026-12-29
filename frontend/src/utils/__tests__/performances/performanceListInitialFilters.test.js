vi.mock("@/store/constants.js", () => ({ constants: { initialize: async () => ({}) } }));
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { getAll } = vi.hoisted(() => ({ getAll: vi.fn() }));
vi.mock("@services/performanceService.js", () => ({ performanceService: { getAll } }));
vi.mock("@services/index.js", () => ({
  performanceAPI: { getAll }, venueAPI: { getAll: async () => ({ data: { venues: [] } }) },
  ticketTypeService: { getAll: async () => [] },
  ResponseExtractor: { extract: (response, key) => response.data[key] },
  handleApiError: vi.fn(),
}));
vi.mock("@components/index.js", () => ({ admin: {} }));
vi.mock("@components/booking/PerformanceCard.js", () => ({ PerformanceCard: {} }));
vi.mock("../../../pages/admin/performances/helpers.js", () => ({ performanceHelperMethods: {} }));
vi.mock("../../../pages/admin/performances/listView.js", () => ({ performanceListMethods: { cleanupListEvents: vi.fn() } }));
vi.mock("../../../pages/admin/performances/showtimeEditor.js", () => ({ showtimeEditorMethods: {} }));
vi.mock("../../../pages/admin/performances/wizard.js", () => ({ performanceWizardMethods: {} }));
vi.mock("../../../pages/admin/performances/details.js", () => ({ performanceDetailMethods: {} }));
vi.mock("../../../pages/admin/performances/seatTemplates.js", () => ({ seatTemplateMethods: {} }));
import publicPage from "../../../pages/PerformancesPage.js";
import adminPage from "../../../pages/admin/PerformancesPage.js";
let page;
const performances = [{ id: 1, title: "Alpha" }, { id: 2, title: "Beta" }];
beforeEach(() => {
  vi.stubGlobal("$", $);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => ({ data: { venues: [] } }) }));
});
afterEach(() => {
  page?.cleanup?.(); page?.performanceFilter?.destroy();
  vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = "";
  window.history.replaceState({}, "", "/");
});
for (const [name, original] of [["public", publicPage], ["admin", adminPage]]) {
  for (const [query, expected] of [["search=Beta", [performances[1]]], ["search=NoMatchXYZ", []], ["", performances]]) {
    test(`${name} initial results match URL query ${query || "(empty)"}`, async () => {
      window.history.replaceState({}, "", `/?${query}`);
      page = { ...original, performanceFilter: null, displayPerformances: vi.fn(), renderStatsBar: vi.fn(), setupEventListeners: vi.fn() };
      document.body.innerHTML = await page.render();
      getAll.mockResolvedValue(name === "public" ? performances : { data: { performances } });
      await page.afterRender();
      expect(page.displayPerformances).toHaveBeenCalledTimes(1);
      expect(page.displayPerformances.mock.calls[0][0].map(item => item.id)).toEqual(expected.map(item => item.id));
      expect(page.performanceFilter.getFilters().search).toBe(new URLSearchParams(query).get("search") || "");
      expect(page.performances).toEqual(performances);
    });
  }
}
