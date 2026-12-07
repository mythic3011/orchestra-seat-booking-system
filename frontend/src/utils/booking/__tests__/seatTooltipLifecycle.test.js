import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { attachSeatTooltipListeners, destroySeatTooltip, getSeatTooltip } from "../seatTooltip.js";

let cleanups;
const attach = target => {
  const cleanup = attachSeatTooltipListeners(target);
  if (cleanup) {cleanups.push(cleanup);}
  return cleanup;
};
const enter = (selector, x = 100) => $(selector).trigger($.Event("mouseenter", { clientX: x, clientY: 100 }));
const leave = selector => $(selector).trigger("mouseleave");
const move = (x = 200) => $(document).trigger($.Event("mousemove", { clientX: x, clientY: 200 }));
const tooltip = () => document.getElementById("seatTooltip");
const visible = () => tooltip()?.classList.contains("opacity-100") || false;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("$", $);
  cleanups = [];
  document.body.innerHTML = "<svg id=\"first\"><g id=\"a\" class=\"interactive-seat\" data-seat-id=\"A1\" data-zone=\"Main\" data-price=\"120\" data-status=\"selected\"></g><g id=\"a2\" class=\"interactive-seat\" data-seat-id=\"A2\"></g></svg><svg id=\"second\"><g id=\"b\" class=\"interactive-seat\" data-seat-id=\"B1\" data-zone=\"Balcony\" data-price=\"90\" data-status=\"occupied\"></g></svg>";
});
afterEach(() => {
  for (const cleanup of cleanups) {cleanup();}
  destroySeatTooltip();
  $(document).off(".seatTooltip");
  document.body.innerHTML = "";
  vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals();
});

test("current hover retains content, status, price and pointer movement", () => {
  attach("#first"); enter("#a");
  expect(visible()).toBe(true);
  expect(tooltip().querySelector("[data-tooltip-title]").textContent).toBe("Seat A1");
  expect(tooltip().querySelector("[data-tooltip-zone]").textContent).toBe("Main");
  expect(tooltip().querySelector("[data-tooltip-status]").textContent).toBe("Selected");
  expect(tooltip().querySelector("[data-tooltip-price]").textContent).toBe("HKD 120");
  const left = tooltip().style.left;
  move(); expect(tooltip().style.left).not.toBe(left);
  leave("#a"); expect(visible()).toBe(false);
  vi.advanceTimersByTime(200); expect(tooltip().classList.contains("hidden")).toBe(true);
});

test("cleanup of one map preserves movement for the other map", () => {
  const first = attach("#first"); attach("#second"); enter("#b");
  const left = tooltip().style.left;
  first(); move();
  expect(visible()).toBe(true);
  expect(tooltip().style.left).not.toBe(left);
});

test("stale cleanup cannot remove a newer attachment on the same map", () => {
  const previous = attach("#first"); attach("#first"); previous(); enter("#a");
  expect(visible()).toBe(true);
});

test("attachment and cleanup preserve independently registered handlers", () => {
  const hover = vi.fn(); const movement = vi.fn();
  $("#first").on("mouseenter.seatTooltip", "g.interactive-seat", hover);
  $(document).on("mousemove.seatTooltip", movement);
  const cleanup = attach("#first"); cleanup(); enter("#a"); move();
  expect(hover).toHaveBeenCalledOnce();
  expect(movement).toHaveBeenCalledOnce();
});

test("cleanup immediately hides the tooltip owned by that map", () => {
  const cleanup = attach("#first"); enter("#a"); cleanup(); cleanup();
  expect(visible()).toBe(false);
  expect(getSeatTooltip().currentSeat).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

test("a late leave from another map cannot hide the current seat", () => {
  attach("#first"); attach("#second"); enter("#a"); enter("#b"); leave("#a");
  expect(visible()).toBe(true);
  expect(getSeatTooltip().currentSeat).toBe("B1");
  expect(tooltip().querySelector("[data-tooltip-status]").textContent).toBe("Occupied");
});

test("a late leave from another seat on the same map cannot hide the current seat", () => {
  attach("#first"); enter("#a"); enter("#a2"); leave("#a");
  expect(visible()).toBe(true);
  expect(getSeatTooltip().currentSeat).toBe("A2");
});

test("showing a new seat cancels the prior fade timer", () => {
  attach("#first"); enter("#a"); leave("#a");
  expect(vi.getTimerCount()).toBe(1);
  enter("#a2"); expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(200); expect(visible()).toBe(true);
});

test("destroy cancels fading and an existing binding can create a new tooltip", () => {
  attach("#first"); enter("#a"); leave("#a"); destroySeatTooltip();
  expect(vi.getTimerCount()).toBe(0);
  expect(tooltip()).toBeNull();
  enter("#a2"); expect(visible()).toBe(true);
});

test("pointer movement releases a tooltip whose map has been removed", () => {
  attach("#first"); enter("#a"); document.getElementById("first").remove(); move();
  expect(visible()).toBe(false);
  expect(getSeatTooltip().currentSeat).toBeNull();
});

test("multi-container cleanup preserves a replacement binding", () => {
  const previous = attach("svg"); attach("#second"); previous();
  enter("#b"); expect(visible()).toBe(true);
  leave("#b"); enter("#a"); expect(visible()).toBe(false);
});

test("cleanup during a fade cancels its owned timer", () => {
  const cleanup = attach("#first"); enter("#a"); leave("#a"); cleanup();
  expect(vi.getTimerCount()).toBe(0);
  expect(tooltip().classList.contains("hidden")).toBe(true);
});

test("cleanup of another map preserves the current fade", () => {
  const first = attach("#first"); attach("#second"); enter("#b"); leave("#b"); first();
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(200); expect(tooltip().classList.contains("hidden")).toBe(true);
});

test("movement releases a seat removed from a still-connected map", () => {
  attach("#first"); enter("#a"); document.getElementById("a").remove(); move();
  expect(visible()).toBe(false);
  expect(getSeatTooltip().currentSeat).toBeNull();
});

test("tooltip attachment uses the imported jQuery without an application global", () => {
  vi.stubGlobal("$", undefined);
  attach(document.getElementById("first")); enter("#a");
  expect(visible()).toBe(true);
});
