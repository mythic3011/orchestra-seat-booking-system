import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
import { createPageLoader } from "../../../router/pageLoader.js";
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
let load; let navigation;
const module = (title, render = () => `<p>${title}</p>`) => ({ title, render: vi.fn(render), afterRender: vi.fn(), cleanup: vi.fn() });
beforeEach(() => {
  vi.stubGlobal("$", $); document.body.innerHTML = "<div id=\"app\"></div>";
  navigation = vi.fn(); load = createPageLoader(navigation); document.title = "initial";
  vi.spyOn(window, "scrollTo").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

test("a superseded render cannot replace the current page or initialize it", async () => {
  const pending = deferred(); const old = module("old", () => pending.promise); const current = module("current");
  const first = load(old); await load(current); pending.resolve("<p>old</p>"); await first;
  expect(document.getElementById("app").textContent).toBe("current"); expect(document.title).toBe("current");
  expect(old.afterRender).not.toHaveBeenCalled(); expect(old.cleanup).toHaveBeenCalledTimes(1);
});

test("superseded render errors cannot replace the current page", async () => {
  const pending = deferred(); const old = module("old", () => pending.promise);
  const first = load(old); await load(module("current")); pending.reject(new Error("stale failure")); await first;
  expect(document.getElementById("app").textContent).toBe("current"); expect(navigation).toHaveBeenCalledTimes(1);
  expect(console.error).not.toHaveBeenCalled();
});

test("superseded afterRender completion cannot change title or scroll", async () => {
  const pending = deferred(); const old = module("old"); old.afterRender.mockReturnValue(pending.promise);
  const first = load(old); await Promise.resolve(); await load(module("current"));
  pending.resolve(); await first;
  expect(document.title).toBe("current"); expect(window.scrollTo).toHaveBeenCalledTimes(1);
});

test("superseded afterRender failure cannot replace current content", async () => {
  const pending = deferred(); const old = module("old"); old.afterRender.mockReturnValue(pending.promise);
  const first = load(old); await Promise.resolve(); await load(module("current"));
  pending.reject(new Error("old setup failed")); await first;
  expect(document.getElementById("app").textContent).toBe("current"); expect(console.error).not.toHaveBeenCalled();
});

test("current failures render literal messages and release partial setup", async () => {
  const failing = module("broken"); failing.afterRender.mockRejectedValue(new Error("<img data-injected src=x> & unavailable"));
  await load(failing);
  expect(document.querySelector("[data-injected]")).toBeNull();
  expect(document.getElementById("app").textContent).toContain("<img data-injected src=x> & unavailable");
  expect(failing.cleanup).toHaveBeenCalledTimes(1);
  await load(module("next")); expect(failing.cleanup).toHaveBeenCalledTimes(1);
});

test("null failure values still render the generic page error", async () => {
  await load(module("broken", () => Promise.reject(null)));
  expect(document.getElementById("app").textContent).toContain("An error occurred");
});

test("same module parameter changes supersede the first render", async () => {
  const pending = deferred(); const shared = module("shared", params => params.id === 1 ? pending.promise : "<p>two</p>");
  const first = load(shared, { id: 1 }); await load(shared, { id: 2 }); pending.resolve("<p>one</p>"); await first;
  expect(document.getElementById("app").textContent).toBe("two"); expect(shared.afterRender).toHaveBeenCalledTimes(1);
});

test("ordinary navigation passes params and cleans up the previous module", async () => {
  const first = module("first"); const second = module("second"); const seo = vi.fn();
  await load(first); await load(second, { id: 5 }, seo);
  expect(first.cleanup).toHaveBeenCalledTimes(1); expect(second.cleanup).not.toHaveBeenCalled();
  expect(second.render).toHaveBeenCalledWith({ id: 5 }); expect(second.afterRender).toHaveBeenCalledWith({ id: 5 });
  expect(seo).toHaveBeenCalledTimes(1); expect(document.title).toBe("second");
});

test("cleanup failure is reported while the replacement page loads", async () => {
  const old = module("old"); old.cleanup.mockImplementation(() => { throw new Error("cleanup failed"); });
  await load(old); await load(module("current"));
  expect(document.getElementById("app").textContent).toBe("current");
  expect(console.error).toHaveBeenCalledWith("Page cleanup error:", expect.any(Error));
});


test("navigation started by cleanup supersedes the interrupted transition", async () => {
  const old = module("old"); const interrupted = module("interrupted"); let newest;
  old.cleanup.mockImplementation(() => { newest = load(module("newest")); });
  await load(old); await load(interrupted); await newest;
  expect(interrupted.render).not.toHaveBeenCalled();
  expect(document.getElementById("app").textContent).toBe("newest");
});

test("navigation started by SEO skips the superseded render", async () => {
  const interrupted = module("interrupted"); let newest;
  await load(interrupted, {}, () => { newest = load(module("newest")); }); await newest;
  expect(interrupted.render).not.toHaveBeenCalled();
  expect(document.getElementById("app").textContent).toBe("newest");
});

test("navigation started by chrome updates skips stale page setup", async () => {
  const interrupted = module("interrupted"); let newest;
  navigation.mockImplementationOnce(() => { newest = load(module("newest")); });
  await load(interrupted); await newest;
  expect(interrupted.afterRender).not.toHaveBeenCalled(); expect(document.title).toBe("newest");
});
