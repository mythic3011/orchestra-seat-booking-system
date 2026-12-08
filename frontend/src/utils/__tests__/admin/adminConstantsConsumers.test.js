import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { constantsRequest, typesRequest, report, dialog } = vi.hoisted(() => ({ constantsRequest: vi.fn(), typesRequest: vi.fn(), report: vi.fn(), dialog: vi.fn() }));
vi.mock("@services/apiClient.js", () => ({ apiClient: { get: constantsRequest }, ticketTypeAPI: { getAll: typesRequest }, handleApiError: report }));
vi.mock("@services/index.js", () => ({
  performanceAPI: { getAll: async () => ({ data: { performances: [] } }) }, venueAPI: { getAll: async () => ({ data: { venues: [] } }) },
  ticketTypeService: { getAll: async () => [{ id: "server-system", name: "System" }, { id: "vip", name: "Custom" }] },
  ResponseExtractor: { extract: (response, key) => response.data[key] }, handleApiError: report,
}));
vi.mock("@components/index.js", () => ({ admin: {} }));
vi.mock("sweetalert2", () => ({ default: { fire: dialog } }));
vi.mock("../../../pages/admin/performances/wizard.js", () => ({ performanceWizardMethods: {} }));
vi.mock("../../../pages/admin/performances/details.js", () => ({ performanceDetailMethods: {} }));
let constants; let admin; let settings;
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = async () => { for (let index = 0; index < 10; index++) { await Promise.resolve(); } };
beforeEach(async () => {
  vi.resetModules(); vi.stubGlobal("$", $); constantsRequest.mockReset().mockResolvedValue({ systemTicketTypeIds: ["server-system"] });
  typesRequest.mockReset().mockResolvedValue({ success: true, data: { ticketTypes: [{ id: "server-system", name: "System" }, { id: "vip", name: "Custom" }] } }); report.mockReset(); dialog.mockReset();
  constants = (await import("../../../store/constants.js")).constants;
  admin = { ...(await import("../../../pages/admin/PerformancesPage.js")).default, performanceFilter: null, displayPerformances: vi.fn() };
  settings = { ...(await import("../../../pages/admin/SettingsPage.js")).default, ticketTypes: [], renderTicketTypeCard: vi.fn(() => "") };
  document.body.innerHTML = await settings.render();
  vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { admin.cleanup(); settings.cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ""; window.history.replaceState({}, "", "/"); });
test("admin initialization waits for constants before installing the editor and filter", async () => {
  const pending = deferred(); constantsRequest.mockReturnValue(pending.promise); document.body.innerHTML = await admin.render();
  const loading = admin.afterRender(); await flush(); expect(admin.displayPerformances).not.toHaveBeenCalled(); expect(constantsRequest).toHaveBeenCalledTimes(1);
  pending.resolve({ systemTicketTypeIds: ["server-system"] }); await loading;
  expect(constants.isInitialized()).toBe(true); expect(admin.displayPerformances).toHaveBeenCalledTimes(1);
  document.body.insertAdjacentHTML("beforeend", admin.renderPricingSections({ pricing: { sections: [{ section: "Standard", tier: "standard" }] } }, 0));
  const labels = [...document.querySelectorAll("label[title]")];
  expect(labels.find(label => label.title === "System").querySelector(".fa-star")).toBeNull();
  expect(labels.find(label => label.title === "Custom").querySelector(".fa-star")).not.toBeNull();
});
test("admin constants failure reports the error without exposing uninitialized filter state", async () => {
  constantsRequest.mockRejectedValue(new Error("constants unavailable")); document.body.innerHTML = await admin.render(); await admin.afterRender();
  expect(admin.performanceFilter).toBeNull(); expect(admin.displayPerformances).not.toHaveBeenCalled(); expect(report).toHaveBeenCalledTimes(1);
});
test("cleanup while constants load prevents late editor initialization", async () => {
  const pending = deferred(); constantsRequest.mockReturnValue(pending.promise); document.body.innerHTML = await admin.render();
  const loading = admin.afterRender(); await flush(); admin.cleanup(); pending.resolve({ systemTicketTypeIds: ["server-system"] }); await loading;
  expect(admin.displayPerformances).not.toHaveBeenCalled(); expect(admin.performanceFilter).toBeNull();
});
test("settings classification uses loaded server IDs instead of its old local list", async () => {
  await settings.afterRender();
  expect(settings.renderTicketTypeCard.mock.calls.map(([type, , system]) => [type.id, system])).toEqual([["server-system", true], ["vip", false]]);
  expect(constantsRequest).toHaveBeenCalledTimes(1);
});
test("settings does not render types against an unfinished constants request", async () => {
  const pending = deferred(); constantsRequest.mockReturnValue(pending.promise); const loading = settings.afterRender(); await flush();
  expect(settings.renderTicketTypeCard).not.toHaveBeenCalled(); pending.resolve({ systemTicketTypeIds: ["server-system"] }); await loading;
  expect(settings.renderTicketTypeCard).toHaveBeenCalledTimes(2);
});
test("settings constants failure uses its load-error path without classifying types", async () => {
  constantsRequest.mockRejectedValue(new Error("constants unavailable")); await settings.afterRender();
  expect(settings.renderTicketTypeCard).not.toHaveBeenCalled(); expect(report).toHaveBeenCalledTimes(1);
});
test("loaded server system type uses the existing cannot-delete dialog", async () => {
  await settings.afterRender(); await settings.deleteTicketType("server-system");
  expect(dialog).toHaveBeenCalledWith(expect.objectContaining({ title: "Cannot Delete Default Type" }));
});
