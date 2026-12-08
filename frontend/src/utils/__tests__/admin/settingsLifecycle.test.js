import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { initialize, getAll, getById, create, report } = vi.hoisted(() => ({ initialize: vi.fn(), getAll: vi.fn(), getById: vi.fn(), create: vi.fn(), report: vi.fn() }));
vi.mock("@/store/constants.js", () => ({ constants: { initialize }, SYSTEM_TICKET_TYPE_IDS: [] }));
vi.mock("@services/apiClient.js", () => ({ ticketTypeAPI: { getAll, getById, create }, handleApiError: report }));
vi.mock("@components/Toast.js", () => ({ Toast: { success: vi.fn() } }));
import original from "../../../pages/admin/SettingsPage.js";
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const data = value => ({ success: true, data: { ticketTypes: value } });
let page;
beforeEach(async () => {
  vi.stubGlobal("$", $); initialize.mockReset().mockResolvedValue({}); getAll.mockReset().mockResolvedValue(data([{ id: "live", name: "Live" }])); report.mockReset(); localStorage.clear();
  page = { ...original, ticketTypes: null, notificationSettings: JSON.parse(JSON.stringify(original.notificationSettings)), renderTicketTypes: vi.fn(), loadNotificationSettings: vi.fn(), editTicketType: vi.fn(), showTicketTypeModal: vi.fn() };
  document.body.innerHTML = await page.render(); vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  page.cleanup();
  for (const selector of [".notification-toggle", ".edit-ticket-type-btn", ".delete-ticket-type-btn", ".duplicate-ticket-type-btn"]) { $(document).off("click", selector).off("change", selector); }
  $(document).off(".testOther"); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = "";
});
test("cleanup during constants loading prevents ticket requests and setup", async () => {
  const pending = deferred(); initialize.mockReturnValue(pending.promise); const loading = page.afterRender(); page.cleanup(); pending.resolve({}); await loading;
  expect(getAll).not.toHaveBeenCalled(); expect(page.loadNotificationSettings).not.toHaveBeenCalled();
});
test("cleanup during ticket loading prevents late data and setup", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise); const loading = page.afterRender(); await Promise.resolve(); page.cleanup(); pending.resolve(data([{ id: "old" }])); await loading;
  expect(page.ticketTypes).toBeNull(); expect(page.renderTicketTypes).not.toHaveBeenCalled(); expect(page.loadNotificationSettings).not.toHaveBeenCalled();
});
test("a replacement list element invalidates initialization", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise); const loading = page.afterRender(); await Promise.resolve();
  document.querySelector("#ticketTypesList").outerHTML = "<div id=ticketTypesList>replacement</div>"; pending.resolve(data([])); await loading;
  expect(page.renderTicketTypes).not.toHaveBeenCalled(); expect(page.loadNotificationSettings).not.toHaveBeenCalled();
});
test("older initialization cannot overwrite a newer visit", async () => {
  const pending = deferred(); getAll.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(data([{ id: "new" }]));
  const old = page.afterRender(); await Promise.resolve(); await page.afterRender(); pending.resolve(data([{ id: "old" }])); await old;
  expect(page.ticketTypes).toEqual([{ id: "new" }]);
});
test("stale request errors cannot report into the departed page", async () => {
  const pending = deferred(); getAll.mockReturnValue(pending.promise); const loading = page.afterRender(); await Promise.resolve(); page.cleanup(); pending.reject(new Error("stale")); await loading;
  expect(report).not.toHaveBeenCalled(); expect(page.renderTicketTypes).not.toHaveBeenCalled();
});
test("missing list starts no requests or listeners", async () => {
  document.querySelector("#ticketTypesList").remove(); await page.afterRender(); expect(initialize).not.toHaveBeenCalled(); expect(getAll).not.toHaveBeenCalled();
});
test("repeated listener setup dispatches one action and preserves other handlers", async () => {
  await page.afterRender(); const other = vi.fn(); $(document).on("click.testOther", ".edit-ticket-type-btn", other);
  page.attachEventListeners(); page.attachEventListeners(); document.querySelector("#ticketTypesList").innerHTML = "<button class=edit-ticket-type-btn data-id=live>Edit</button>";
  $(".edit-ticket-type-btn").trigger("click"); expect(page.editTicketType).toHaveBeenCalledExactlyOnceWith("live"); expect(other).toHaveBeenCalledTimes(1);
});
test("cleanup detaches retained action and add controls", async () => {
  await page.afterRender(); document.querySelector("#ticketTypesList").innerHTML = "<button class=edit-ticket-type-btn data-id=live>Edit</button>";
  const edit = document.querySelector(".edit-ticket-type-btn"); const add = document.querySelector("#addTicketTypeBtn"); page.cleanup(); edit.click(); add.click();
  expect(page.editTicketType).not.toHaveBeenCalled(); expect(page.showTicketTypeModal).not.toHaveBeenCalled();
});
test("matching action controls outside the settings root are ignored", async () => {
  await page.afterRender(); const outside = document.createElement("button"); outside.className = "edit-ticket-type-btn"; outside.dataset.id = "outside"; document.body.append(outside); outside.click();
  expect(page.editTicketType).not.toHaveBeenCalled();
});
test("overlapping ticket refreshes keep the newer data", async () => {
  await page.afterRender(); const pending = deferred(); getAll.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(data([{ id: "new" }]));
  const old = page.loadTicketTypes(); await Promise.resolve(); await page.loadTicketTypes(); pending.resolve(data([{ id: "old" }])); await old;
  expect(page.ticketTypes).toEqual([{ id: "new" }]);
});
test("current failures still report and render the empty state", async () => {
  getAll.mockRejectedValue(new Error("current")); await page.afterRender(); expect(report).toHaveBeenCalledTimes(1); expect(page.ticketTypes).toEqual([]); expect(page.renderTicketTypes).toHaveBeenCalledTimes(1);
});
test("ordinary initialization retains data and disabled-delete protection", async () => {
  await page.afterRender(); page.deleteTicketType = vi.fn(); document.querySelector("#ticketTypesList").innerHTML = "<button class=delete-ticket-type-btn disabled data-id=protected>Delete</button>";
  document.querySelector(".delete-ticket-type-btn").click(); expect(page.deleteTicketType).not.toHaveBeenCalled(); expect(page.ticketTypes).toEqual([{ id: "live", name: "Live" }]);
});

test("tab changes and preference toggles stay inside their page", async () => {
  await page.afterRender();
  document.body.insertAdjacentHTML("beforeend", "<button class=\"settings-tab bg-indigo-600\" data-tab=\"outside\"></button><div class=\"settings-panel\" id=\"outside-content\"></div><input class=\"notification-toggle\" type=\"checkbox\" data-category=\"bookings\" data-key=\"newBooking\">");
  const outside = document.body.lastElementChild;
  outside.checked = false; $(outside).trigger("change");
  expect(page.notificationSettings.bookings.newBooking).toBe(true);
  page.switchTab("notifications");
  expect(document.getElementById("outside-content").classList.contains("hidden")).toBe(false);
  expect(document.querySelector("[data-tab=\"outside\"]").classList.contains("bg-indigo-600")).toBe(true);
  const inside = document.querySelector("main .notification-toggle[data-category=\"bookings\"][data-key=\"newBooking\"]");
  inside.checked = false; $(inside).trigger("change");
  expect(page.notificationSettings.bookings.newBooking).toBe(false);
});
test("detached roots cannot dispatch actions even before router cleanup", async () => {
  await page.afterRender(); const add = document.getElementById("addTicketTypeBtn"); document.querySelector("main").remove(); add.click();
  expect(page.showTicketTypeModal).not.toHaveBeenCalled();
});
test("an older failed refresh cannot discard newer data", async () => {
  await page.afterRender(); const pending = deferred(); getAll.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(data([{ id: "new" }]));
  const old = page.loadTicketTypes(); await Promise.resolve(); await page.loadTicketTypes(); pending.reject(new Error("old")); await old;
  expect(page.ticketTypes).toEqual([{ id: "new" }]); expect(report).not.toHaveBeenCalled();
});
test("a mutation completing after a new visit does not refresh that visit", async () => {
  await page.afterRender(); const pending = deferred(); getById.mockReturnValue(pending.promise); create.mockResolvedValue({});
  const mutation = page.duplicateTicketType("live"); await page.afterRender();
  pending.resolve({ success: true, data: { ticketType: { id: "live", name: "Live" } } }); await mutation;
  expect(create).toHaveBeenCalledTimes(1); expect(getAll).toHaveBeenCalledTimes(2);
});
