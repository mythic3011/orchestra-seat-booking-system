import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime.js";
const { initModal, destroy } = vi.hoisted(() => ({ initModal: vi.fn(), destroy: vi.fn() }));
vi.mock("../../ui/scrollbar.js", () => ({ scrollbarUtils: { initModal, destroy } }));
vi.mock("@components/common/Avatar.js", () => ({ Avatar: { render: () => "" } }));
import { UserModals } from "../../../pages/admin/UsersPage.modals.js";
dayjs.extend(relativeTime);
let fades; let instance; let originalDollar;
const open = onClose => UserModals.showViewUserModal({ name: "Sample", username: "sample", birthday: "2000-01-01", createdAt: "2020-01-01" }, [], 0, onClose);
beforeEach(() => {
  originalDollar = globalThis.$; globalThis.$ = $; fades = []; instance = {}; initModal.mockReset().mockReturnValue(instance); destroy.mockReset();
  vi.spyOn($.fn, "fadeOut").mockImplementation(function (duration, callback) { const target = this[0]; fades.push(() => callback.call(target)); return this; });
});
afterEach(() => { $(document).off(); document.body.innerHTML = ""; vi.restoreAllMocks(); globalThis.$ = originalDollar; });
test("closing releases the owned scrollbar before removing modal DOM", () => {
  open(); destroy.mockImplementation(owned => { expect(owned).toBe(instance); expect(document.getElementById("viewUserModal")).not.toBeNull(); });
  $("#closeViewUserBtn").trigger("click"); fades[0](); expect(destroy).toHaveBeenCalledTimes(1); expect(document.getElementById("viewUserModal")).toBeNull();
});
test("repeated close requests own one animation and callback", () => {
  const onClose = vi.fn(); open(onClose); $("#closeViewUserBtn").trigger("click").trigger("click");
  expect(fades).toHaveLength(1); fades[0](); expect(onClose).toHaveBeenCalledTimes(1);
});
test("modal setup does not intercept unrelated page content clicks", () => {
  document.body.innerHTML = "<div class=\"bg-white rounded-lg shadow-xl\" id=\"outside\">Outside</div>";
  const click = vi.fn(); $(document).on("click.other", click); open(); $("#outside").trigger("click"); expect(click).toHaveBeenCalledTimes(1);
});
test("closing preserves other document key handlers", () => {
  const key = vi.fn(); $(document).on("keydown.viewUserModal", key); open(); $("#closeViewUserBtn").trigger("click");
  $(document).trigger($.Event("keydown", { key: "a" })); expect(key).toHaveBeenCalledTimes(1);
});
test("clicking modal content leaves it open", () => { open(); $("#viewUserModal h3").trigger("click"); expect(fades).toHaveLength(0); });

const confirm = options => UserModals.showConfirmModal({ title: "Confirm", message: "Proceed?", ...options });
test("confirmation accepts only one confirm click", () => {
  const onConfirm = vi.fn(); confirm({ onConfirm }); $("#confirmBtn").trigger("click").trigger("click");
  expect(fades).toHaveLength(1); fades[0](); expect(onConfirm).toHaveBeenCalledTimes(1);
});
test("confirmation keeps the first decision when cancel follows confirm", () => {
  const onConfirm = vi.fn(); const onCancel = vi.fn(); confirm({ onConfirm, onCancel });
  $("#confirmBtn").trigger("click"); $("#cancelConfirmBtn").trigger("click"); fades.forEach(finish => finish());
  expect(onConfirm).toHaveBeenCalledTimes(1); expect(onCancel).not.toHaveBeenCalled();
});
test("confirmation keeps cancellation when confirm follows cancel", () => {
  const onConfirm = vi.fn(); const onCancel = vi.fn(); confirm({ onConfirm, onCancel });
  $("#cancelConfirmBtn").trigger("click"); $("#confirmBtn").trigger("click"); fades.forEach(finish => finish());
  expect(onCancel).toHaveBeenCalledTimes(1); expect(onConfirm).not.toHaveBeenCalled();
});
test("confirmation preserves unrelated page click propagation", () => {
  document.body.innerHTML = "<div class=\"bg-white rounded-lg shadow-xl\" id=\"outside\">Outside</div>";
  const click = vi.fn(); $(document).on("click.other", click); confirm({}); $("#outside").trigger("click"); expect(click).toHaveBeenCalledTimes(1);
});
test("confirmation cleanup preserves other key handlers", () => {
  const key = vi.fn(); $(document).on("keydown.confirmModal", key); confirm({}); $("#cancelConfirmBtn").trigger("click");
  $(document).trigger($.Event("keydown", { key: "a" })); expect(key).toHaveBeenCalledTimes(1);
});
test("confirmation content clicks leave the modal open", () => { confirm({}); $("#confirmModal h3").trigger("click"); expect(fades).toHaveLength(0); });
test("confirmation backdrop cancellation calls its callback after removal", () => {
  const onCancel = vi.fn(() => expect(document.getElementById("confirmModal")).toBeNull()); confirm({ onCancel });
  $("#confirmModal").trigger("click"); expect(onCancel).not.toHaveBeenCalled(); fades[0](); expect(onCancel).toHaveBeenCalledTimes(1);
});
