import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
import { initSeatMapPanzoom } from "../../panzoomSeatMap.js";
let frames;
let frameId;
let instances;
const create = (id = "map-a") => {
  document.body.insertAdjacentHTML("beforeend", `<div id="${id}"><svg viewBox="0 0 400 300"><g></g></svg></div>`);
  const element = document.getElementById(id);
  element.querySelector("svg").getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width: 400, height: 300 });
  element.querySelector("g").getBBox = () => ({ x: 0, y: 0, width: 200, height: 100 });
  const controller = initSeatMapPanzoom(element);
  instances.push(controller);
  return controller;
};
const flushFrames = () => {
  const queued = [...frames.values()]; frames.clear();
  queued.forEach(callback => callback(performance.now() + 1000));
};
beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal("$", $);
  frames = new Map(); frameId = 0; instances = [];
  vi.stubGlobal("requestAnimationFrame", vi.fn(callback => { frames.set(++frameId, callback); return frameId; }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn(id => frames.delete(id)));
});
afterEach(() => {
  instances.forEach(controller => controller.dispose());
  $(document).off(".panzoom"); vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

test("disposing one map preserves another map's keyboard handler and unrelated handlers", () => {
  const first = create(); const second = create("map-b");
  const pan = vi.spyOn(second.getInstance(), "panBy"); const unrelated = vi.fn();
  $(document).on("keydown.panzoom", unrelated);
  first.dispose();
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  expect(pan).toHaveBeenCalledExactlyOnceWith({ x: -50, y: 0 });
  expect(unrelated).toHaveBeenCalledTimes(1);
});

test.each(["wheel", "touchstart", "touchmove"])("disposing removes the native %s propagation guard", (type) => {
  const controller = create(); const svg = document.querySelector("svg");
  const parent = vi.fn(); svg.parentElement.addEventListener(type, parent);
  controller.dispose();
  svg.dispatchEvent(new window.Event(type, { bubbles: true }));
  expect(parent).toHaveBeenCalledTimes(1);
});

test("disposing cancels delayed fitting", async () => {
  const controller = create();
  const resize = vi.spyOn(controller.getInstance(), "resize"); const fit = vi.spyOn(controller.getInstance(), "fit");
  controller.dispose(); await vi.advanceTimersByTimeAsync(100);
  expect(resize).not.toHaveBeenCalled(); expect(fit).not.toHaveBeenCalled();
});

test("disposing removes the touch hint and its timers", () => {
  const controller = create();
  expect(document.body.textContent).toContain("Pinch to zoom");
  controller.dispose();
  expect(document.body.textContent).not.toContain("Pinch to zoom");
  expect(vi.getTimerCount()).toBe(0);
});

test.each([false, true])("disposing cancels pending transforms and zoom=%s frames", zoom => {
  const controller = create(); const layer = document.querySelector("g");
  const write = vi.spyOn(layer, "setAttribute");
  if (zoom) { controller.zoomIn(); }
  controller.dispose(); flushFrames();
  expect(write).not.toHaveBeenCalled(); expect(frames.size).toBe(0);
});

test("repeated zoom actions replace their pending animation", () => {
  const controller = create();
  controller.zoomIn(); controller.zoomIn(); controller.zoomOut();
  expect(frames.size).toBeLessThanOrEqual(2);
});

test("repeated drag starts attach one document move handler", () => {
  const controller = create(); const move = vi.spyOn(controller.getInstance(), "_handleMouseMove");
  const svg = document.querySelector("svg");
  svg.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, clientX: 0, clientY: 0 }));
  svg.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, clientX: 0, clientY: 0 }));
  document.dispatchEvent(new window.MouseEvent("mousemove", { bubbles: true, clientX: 20, clientY: 20 }));
  expect(move).toHaveBeenCalledTimes(1);
});

test("live keyboard input and delayed fit still work", async () => {
  const controller = create(); const fit = vi.spyOn(controller.getInstance(), "fit");
  const pan = vi.spyOn(controller.getInstance(), "panBy");
  await vi.advanceTimersByTimeAsync(100);
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  expect(fit).toHaveBeenCalledTimes(1); expect(pan).toHaveBeenCalledExactlyOnceWith({ x: 50, y: 0 });
});


test("live zoom writes the SVG transform and completes its animation", () => {
  const controller = create(); flushFrames();
  const layer = document.querySelector("g");
  controller.zoomIn(); flushFrames();
  expect(controller.getInstance().scale).toBeCloseTo(1.1);
  expect(layer.getAttribute("transform")).toContain("scale(1.1)");
  expect(controller.getInstance().isZooming).toBe(false);
  expect(frames.size).toBe(0);
});

test("the touch hint expires during normal use", async () => {
  create();
  await vi.advanceTimersByTimeAsync(3500);
  expect(document.body.textContent).not.toContain("Pinch to zoom");
  expect(vi.getTimerCount()).toBe(0);
});

test("direct instance destruction also releases wrapper-created resources", () => {
  const controller = create();
  controller.getInstance().destroy();
  expect(vi.getTimerCount()).toBe(0);
  expect(frames.size).toBe(0);
  expect(document.body.textContent).not.toContain("Pinch to zoom");
});
