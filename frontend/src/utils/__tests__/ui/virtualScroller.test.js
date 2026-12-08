import { afterEach, beforeEach, expect, test, vi } from "vitest";
import $ from "jquery";
import { performanceOptimizer } from "../../performance.js";
let container; let frames; let controllers; let frameId;
const items = count => Array.from({ length: count }, (_, index) => index);
const create = (data = items(100), render = value => `<p>${value}</p>`, height = 10) => {
  const controller = performanceOptimizer.createVirtualScroller(container, data, render, height);
  controllers.push(controller); return controller;
};
const advanceFrame = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn()); };
beforeEach(() => {
  vi.useFakeTimers(); frames = new Map(); controllers = []; frameId = 0;
  vi.stubGlobal("$", $);
  vi.stubGlobal("requestAnimationFrame", fn => { frames.set(++frameId, fn); return frameId; });
  vi.stubGlobal("cancelAnimationFrame", id => frames.delete(id));
  container = document.createElement("div"); container.style.height = "30px"; document.body.append(container);
});
afterEach(() => {
  controllers.forEach(controller => controller.destroy?.()); container.remove();
  vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals();
});

test("updates recompute the spacer height", () => {
  const controller = create(items(5)); controller.update(items(20));
  expect(container.firstElementChild.style.height).toBe("200px");
});

test("shrinking data clamps an old scroll offset to visible rows", () => {
  container.scrollTop = 900; const controller = create(); controller.update(items(2));
  expect(container.scrollTop).toBe(0);
  expect([...container.querySelectorAll("p")].map(el => el.textContent)).toEqual(["0", "1"]);
});

test("shrinking to a nonempty viewport keeps the final page visible", () => {
  container.scrollTop = 900; const controller = create(); controller.update(items(8));
  expect(container.scrollTop).toBe(50);
  expect(container.querySelector("p").textContent).toBe("5");
});

test("viewport changes are reflected during updates", () => {
  const controller = create(); container.style.height = "60px"; controller.update(items(100));
  expect(container.querySelectorAll("p")).toHaveLength(8);
});

test("rapid scroll events render the final offset with one queued frame", () => {
  const render = vi.fn(value => `<p>${value}</p>`); create(items(100), render); render.mockClear();
  container.scrollTop = 100; $(container).trigger("scroll");
  container.scrollTop = 200; $(container).trigger("scroll");
  expect(frames.size).toBe(1); advanceFrame();
  expect(container.querySelector("p").textContent).toBe("20"); expect(render).toHaveBeenCalledTimes(5);
});

test("destruction cancels queued rendering and only its own listener", () => {
  const observer = vi.fn(); $(container).on("scroll", observer); const controller = create();
  $(container).trigger("scroll"); expect(frames.size).toBe(1);
  controller.destroy(); controller.destroy(); expect(frames.size).toBe(0);
  container.innerHTML = "replacement"; $(container).trigger("scroll"); advanceFrame();
  expect(container.textContent).toBe("replacement"); expect(observer).toHaveBeenCalledTimes(2);
  $(container).off("scroll", observer);
});

test("updates after destruction cannot overwrite replacement content", () => {
  const controller = create(); controller.destroy(); container.innerHTML = "replacement";
  controller.update(items(3)); expect(container.textContent).toBe("replacement");
});

test("empty data has a zero-height spacer and no rendered rows", () => {
  const controller = create(); controller.update([]);
  expect(container.firstElementChild.style.height).toBe("0px"); expect(container.querySelectorAll("p")).toHaveLength(0);
});

test("initial rendering is limited to viewport rows and overscan", () => {
  const render = vi.fn(value => `<p>${value}</p>`); create(items(10000), render);
  expect(render).toHaveBeenCalledTimes(5); expect(container.firstElementChild.style.height).toBe("100000px");
});


test("the final rapid-scroll position is not dropped", () => {
  create(); container.scrollTop = 100; $(container).trigger("scroll");
  container.scrollTop = 200; $(container).trigger("scroll");
  advanceFrame(); vi.advanceTimersByTime(100);
  expect(container.querySelector("p").textContent).toBe("20");
});
