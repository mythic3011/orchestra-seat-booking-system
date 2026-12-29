import { beforeEach, afterEach, expect, test, vi, describe } from "vitest";
import $ from "jquery";
const { read, validate, upload, success, error } = vi.hoisted(() => ({ read: vi.fn(), validate: vi.fn(), upload: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("../../core/fileHandler.js", () => ({ fileHandler: { readAsDataURL: read, validateFile: validate, upload } }));
vi.mock("../../ui/notification.js", () => ({ notify: { success, error } }));
import * as rootUpload from "../../../components/ImageUpload.js";
import * as legacyUpload from "../../../components/forms/ImageUpload.js";
let originalDollar;
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const render = () => { document.body.innerHTML = "<input id=\"file\" type=\"file\"><div id=\"preview\"></div>"; };
const change = (files = [{ name: "sample" }]) => { const input = document.getElementById("file"); Object.defineProperty(input, "files", { value: files, configurable: true }); return $(input).triggerHandler("change"); };
beforeEach(() => { originalDollar = globalThis.$; globalThis.$ = $; vi.resetAllMocks(); validate.mockReturnValue(true); read.mockResolvedValue("data:image/png;base64,AA"); render(); });
afterEach(() => { document.body.innerHTML = ""; globalThis.$ = originalDollar; });
for (const [name, api] of [["root", rootUpload], ["forms", legacyUpload]]) {
  const { initImageUpload, clearImageUpload } = api;
  describe(name, () => {
test("repeated initialization reads a selection once", async () => { initImageUpload("file", "preview"); initImageUpload("file", "preview"); await change(); expect(read).toHaveBeenCalledTimes(1); });
test("a newer selection owns preview and callbacks", async () => {
  const old = deferred(); read.mockReturnValueOnce(old.promise).mockResolvedValue("data:image/png;base64,BB"); const selected = vi.fn(); initImageUpload("file", "preview", { onImageSelect: selected });
  const pending = change(); await change(); old.resolve("data:image/png;base64,AA"); await pending;
  expect(document.querySelector("img").getAttribute("src")).toContain("BB"); expect(selected).toHaveBeenCalledTimes(1);
});
test("a replaced preview cannot receive a pending read", async () => {
  const pending = deferred(); read.mockReturnValue(pending.promise); const selected = vi.fn(); initImageUpload("file", "preview", { onImageSelect: selected });
  const result = change(); render(); pending.resolve("data:image/png;base64,AA"); await result;
  expect(document.querySelector("img")).toBeNull(); expect(selected).not.toHaveBeenCalled();
});
test("cleanup invalidates pending reads and detaches only its handler", async () => {
  const pending = deferred(); read.mockReturnValue(pending.promise); const selected = vi.fn(); const other = vi.fn(); $("#file").on("change.other", other);
  const cleanup = initImageUpload("file", "preview", { onImageSelect: selected }); const result = change(); expect(typeof cleanup).toBe("function"); cleanup(); pending.resolve("data:image/png;base64,AA"); await result;
  await change(); expect(read).toHaveBeenCalledTimes(1); expect(other).toHaveBeenCalledTimes(2); expect(selected).not.toHaveBeenCalled();
});
test("clearing invalidates a pending read", async () => {
  const pending = deferred(); read.mockReturnValue(pending.promise); initImageUpload("file", "preview"); const result = change(); clearImageUpload("file", "preview"); pending.resolve("data:image/png;base64,AA"); await result; expect(document.querySelector("img")).toBeNull();
});
test("an empty selection invalidates its preceding read", async () => {
  const pending = deferred(); read.mockReturnValue(pending.promise); initImageUpload("file", "preview"); const result = change(); await change([]); pending.resolve("data:image/png;base64,AA"); await result; expect(document.querySelector("img")).toBeNull();
});
test("stale upload completion cannot notify or call completion", async () => {
  const pending = deferred(); upload.mockReturnValue(pending.promise); const complete = vi.fn(); initImageUpload("file", "preview", { uploadEndpoint: "/upload", onUploadComplete: complete });
  const result = change(); await Promise.resolve(); clearImageUpload("file", "preview"); pending.resolve({ success: true, data: {} }); await result;
  expect(success).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled();
});
test("ordinary selection keeps preview and callback behavior", async () => { const selected = vi.fn(); initImageUpload("file", "preview", { onImageSelect: selected }); await change(); expect(document.querySelector("img")).not.toBeNull(); expect(selected).toHaveBeenCalledTimes(1); });

  });
}
