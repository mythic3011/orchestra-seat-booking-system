import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SeatMapTooltip } from "../../ui/seatMapTooltip.js";

let tooltip;
let container;
let seat;
const enter = (element) => element.dispatchEvent(new window.MouseEvent("mouseenter", { clientX: 20, clientY: 30 }));
const leave = (element) => element.dispatchEvent(new window.MouseEvent("mouseleave"));

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement("div");
  seat = document.createElement("button");
  seat.dataset.fullId = "stalls-a1";
  container.append(seat);
  document.body.append(container);
  tooltip = new SeatMapTooltip("lifecycle-fixture-tooltip");
});
afterEach(() => {
  tooltip.destroy();
  container.remove();
  vi.clearAllTimers();
  vi.useRealTimers();
});

test("reattaching replaces listeners and a leave cancels every pending hover", () => {
  tooltip.attach(container, new Map(), {});
  tooltip.attach(container, new Map(), {});
  enter(seat);
  leave(seat);
  vi.runAllTimers();
  expect(tooltip.tooltip.style.display).toBe("none");
});

test("destroy cancels hover work and removes listeners from surviving seat elements", () => {
  tooltip.attach(container, new Map(), {});
  tooltip.attach(container, new Map(), {});
  enter(seat);
  tooltip.destroy();
  expect(() => vi.runAllTimers()).not.toThrow();
  enter(seat);
  expect(vi.getTimerCount()).toBe(0);
  expect(() => seat.dispatchEvent(new window.MouseEvent("mousemove"))).not.toThrow();
  expect(document.getElementById("lifecycle-fixture-tooltip")).toBeNull();
});

test("a new hover replaces a pending hover even without a leave event", () => {
  tooltip.attach(container, new Map(), {});
  enter(seat);
  enter(seat);
  expect(vi.getTimerCount()).toBe(1);
  leave(seat);
  expect(vi.getTimerCount()).toBe(0);
});

test("reattaching to a new map cancels old hover work and uses only current details", () => {
  tooltip.attach(container, new Map(), { "stalls-a1": { section: "Old section" } });
  enter(seat);
  const newContainer = document.createElement("div");
  const newSeat = seat.cloneNode();
  newContainer.append(newSeat);
  container.append(newContainer);
  tooltip.attach(newContainer, new Map(), { "stalls-a1": { section: "New section" } });
  vi.runAllTimers();
  expect(tooltip.tooltip.style.display).toBe("none");
  enter(seat);
  expect(vi.getTimerCount()).toBe(0);
  enter(newSeat);
  vi.runAllTimers();
  expect(tooltip.tooltip.textContent).toContain("New section");
  expect(tooltip.tooltip.textContent).not.toContain("Old section");
  expect(tooltip.tooltip.style.display).toBe("block");
});

test("ordinary hover still renders once and unrelated listeners survive attachment and destruction", () => {
  const observer = vi.fn();
  seat.addEventListener("mouseenter", observer);
  const render = vi.spyOn(tooltip, "formatAvailableTooltip");
  tooltip.attach(container, new Map(), { "stalls-a1": { section: "Stalls", price: 25 } });
  tooltip.attach(container, new Map(), { "stalls-a1": { section: "Stalls", price: 25 } });
  enter(seat);
  vi.advanceTimersByTime(150);
  expect(render).toHaveBeenCalledTimes(1);
  expect(tooltip.tooltip.textContent).toContain("HKD 25.00");
  expect(observer).toHaveBeenCalledTimes(1);
  leave(seat);
  expect(tooltip.tooltip.style.display).toBe("none");
  tooltip.destroy();
  enter(seat);
  expect(observer).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});
