import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("page", () => ({ default: navigate }));
import { initSPALinks } from "../../core/navigation.js";
import { createModal, initModalCloseHandlers, cleanupModalHandlers } from "../../../components/Modal.js";
let originalDollar;
beforeEach(() => { originalDollar = globalThis.$; globalThis.$ = $; $.fx.off = true; navigate.mockReset(); });
afterEach(() => { $(document).off(); document.body.innerHTML = ""; $.fx.off = false; globalThis.$ = originalDollar; });
test("repeated SPA setup routes each click once", () => {
  document.body.innerHTML = "<a data-link href=\"/performances\">Shows</a>";
  initSPALinks(); initSPALinks(); $("a").trigger("click");
  expect(navigate).toHaveBeenCalledExactlyOnceWith("/performances");
});
test("SPA setup preserves other delegated click handlers", () => {
  const observer = vi.fn(); $(document).on("click.other", "a[data-link]", observer);
  document.body.innerHTML = "<a data-link href=\"#\">Anchor</a>";
  initSPALinks(); $("a").trigger("click");
  expect(observer).toHaveBeenCalledTimes(1); expect(navigate).not.toHaveBeenCalled();
});
test("modal setup preserves document lifecycle observers", () => {
  const observer = vi.fn(); $(document).on("modal:opened.modal", observer);
  initModalCloseHandlers(); $(document).trigger("modal:opened.modal");
  expect(observer).toHaveBeenCalledTimes(1);
});
test("modal cleanup preserves document lifecycle observers", () => {
  initModalCloseHandlers(); const observer = vi.fn(); $(document).on("modal:closed.modal", observer);
  cleanupModalHandlers(); $(document).trigger("modal:closed.modal");
  expect(observer).toHaveBeenCalledTimes(1);
});
test("repeated modal setup closes once", () => {
  document.body.innerHTML = createModal({ id: "sampleModal", title: "Sample" });
  const beforeClose = vi.fn(); $("#sampleModal").on("modal:beforeClose.modal", beforeClose);
  initModalCloseHandlers(); initModalCloseHandlers(); $(".modal-close").trigger("click");
  expect(beforeClose).toHaveBeenCalledTimes(1);
});
test("modal cleanup removes its delegated controls", () => {
  document.body.innerHTML = createModal({ id: "sampleModal", title: "Sample" });
  const beforeClose = vi.fn(); $("#sampleModal").on("modal:beforeClose.modal", beforeClose);
  initModalCloseHandlers(); cleanupModalHandlers(); $(".modal-close").trigger("click");
  expect(beforeClose).not.toHaveBeenCalled();
});
