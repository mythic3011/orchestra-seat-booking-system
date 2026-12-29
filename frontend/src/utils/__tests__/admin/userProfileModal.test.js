import { beforeEach, afterEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { initModal, destroy, imageCleanup } = vi.hoisted(() => ({ initModal: vi.fn(), destroy: vi.fn(), imageCleanup: vi.fn() }));
vi.mock("../../ui/scrollbar.js", () => ({ scrollbarUtils: { initModal, destroy } }));
vi.mock("@components/ImageUpload.js", () => ({ initImageUpload: vi.fn(() => imageCleanup), getImageDataURL: vi.fn() }));
import { userProfileMethods } from "../../../pages/admin/users/profile.js";
let owner; let fades; let originalDollar;
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
beforeEach(() => {
  originalDollar = globalThis.$; globalThis.$ = $; fades = []; initModal.mockReset().mockReturnValue({}); destroy.mockReset(); imageCleanup.mockReset();
  owner = { ...userProfileMethods, generateEditUserTitle: () => "", generateEditUserFormHTML: () => "", generateAddUserTitle: () => "", generateAddUserFormHTML: () => "", validateEditUserForm: vi.fn().mockResolvedValue({}), validateAddUserForm: vi.fn().mockResolvedValue({}), saveUserChanges: vi.fn().mockResolvedValue(), createNewUser: vi.fn().mockResolvedValue() };
  vi.spyOn($.fn, "fadeOut").mockImplementation(function (duration, callback) { const root = this[0]; fades.push(() => callback.call(root)); return this; });
});
afterEach(() => { $(document).off(); document.body.innerHTML = ""; vi.restoreAllMocks(); globalThis.$ = originalDollar; });
for (const mode of ["Edit", "Add"]) {
  const id = `${mode.toLowerCase()}UserModal`;
  const show = () => owner[`show${mode}UserModal`]({ userId: "sample" });
  const close = () => owner[`close${mode}UserModal`]();
  const validate = () => owner[`validate${mode}UserForm`];
  const mutation = () => owner[mode === "Edit" ? "saveUserChanges" : "createNewUser"];
  test(`${mode} close releases its scrollbar once`, () => {
    show(); close(); close(); expect(imageCleanup).toHaveBeenCalledTimes(1); expect(fades).toHaveLength(1); fades[0](); expect(destroy).toHaveBeenCalledExactlyOnceWith(initModal.mock.results[0].value);
  });
  test(`${mode} old save completion cannot close a later modal`, async () => {
    const pending = deferred(); mutation().mockReturnValue(pending.promise); show();
    const save = $(`#save${mode}User`).triggerHandler("click"); await Promise.resolve(); close(); fades[0](); show();
    pending.resolve(); await save; expect(fades).toHaveLength(1); expect(document.getElementById(id)).not.toBeNull();
  });
  test(`${mode} closed validation cannot start a mutation`, async () => {
    const pending = deferred(); validate().mockReturnValue(pending.promise); show();
    const save = $(`#save${mode}User`).triggerHandler("click"); close(); pending.resolve({}); await save;
    expect(mutation()).not.toHaveBeenCalled();
  });
  test(`${mode} pending save is dispatched once`, async () => {
    const pending = deferred(); mutation().mockReturnValue(pending.promise); show();
    const first = $(`#save${mode}User`).triggerHandler("click"); const second = $(`#save${mode}User`).triggerHandler("click"); await Promise.resolve();
    expect(mutation()).toHaveBeenCalledTimes(1); pending.resolve(); await Promise.all([first, second]);
  });
  test(`${mode} invalid validation permits another attempt`, async () => {
    validate().mockResolvedValueOnce(false); show();
    await $(`#save${mode}User`).triggerHandler("click"); expect(mutation()).not.toHaveBeenCalled();
    expect($(`#save${mode}User`).prop("disabled")).toBe(false);
    await $(`#save${mode}User`).triggerHandler("click"); expect(mutation()).toHaveBeenCalledTimes(1);
  });
  test(`${mode} failed save releases submission state`, async () => {
    mutation().mockRejectedValueOnce(new Error("unavailable")); show();
    await expect($(`#save${mode}User`).triggerHandler("click")).rejects.toThrow("unavailable");
    expect($(`#save${mode}User`).prop("disabled")).toBe(false);
    await $(`#save${mode}User`).triggerHandler("click"); expect(mutation()).toHaveBeenCalledTimes(2);
  });
  test(`${mode} old animation completion preserves a newer close slot`, () => {
    show(); close(); show(); fades[0](); close(); expect(fades).toHaveLength(2); fades[1]();
    expect(document.getElementById(id)).toBeNull(); expect(destroy).toHaveBeenCalledTimes(2);
  });
  test(`${mode} setup preserves unrelated page click propagation`, () => {
    document.body.innerHTML = "<div class=\"bg-white rounded-lg shadow-xl\" id=\"outside\">Outside</div>";
    const click = vi.fn(); $(document).on("click.other", click); show(); $("#outside").trigger("click"); expect(click).toHaveBeenCalledTimes(1);
  });

}
