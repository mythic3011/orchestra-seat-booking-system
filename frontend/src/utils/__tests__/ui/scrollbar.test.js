import { beforeEach, afterEach, expect, test, vi } from "vitest";
const { factory } = vi.hoisted(() => ({ factory: vi.fn() }));
vi.mock("overlayscrollbars", () => ({ OverlayScrollbars: factory }));
import { scrollbarUtils, initializeScrollbars } from "../../ui/scrollbar.js";
let instances;
beforeEach(() => {
  instances = new WeakMap(); factory.mockReset().mockImplementation((el, config) => {
    if (instances.has(el)) { return instances.get(el); }
    if (!config) { return undefined; }
    const instance = { config, options: vi.fn(update => { instance.config = update; }), destroy: vi.fn() };
    instances.set(el, instance); return instance;
  });
  document.body.innerHTML = "<div id=\"target\"></div>";
});
afterEach(() => { document.body.innerHTML = ""; });
test("reinitialization applies new options to the existing instance", () => {
  const first = scrollbarUtils.init("#target");
  const second = scrollbarUtils.init("#target", { overflow: { x: "scroll" } });
  expect(second).toBe(first); expect(second.config.overflow.x).toBe("scroll");
});
test("overlapping startup selectors apply table overflow options", () => {
  const target = document.getElementById("target"); target.className = "custom-scrollbar data-table-container";
  initializeScrollbars(); expect(instances.get(target).config.overflow.x).toBe("scroll");
});
test("first initialization retains defaults and accepts element input", () => {
  const target = document.getElementById("target"); const instance = scrollbarUtils.init(target);
  expect(instance.config.overflow.x).toBe("hidden"); expect(instance.config.scrollbars.autoHideDelay).toBe(800);
});
test("missing targets start no instances", () => {
  expect(scrollbarUtils.init(null)).toBeNull(); expect(scrollbarUtils.init("#missing")).toBeNull(); expect(factory).not.toHaveBeenCalled();
});
