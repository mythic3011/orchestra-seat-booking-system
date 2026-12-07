import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { initPanzoom } = vi.hoisted(() => ({ initPanzoom: vi.fn() }));
vi.mock("@utils/panzoomSeatMap.js", () => ({ initSeatMapPanzoom: initPanzoom }));
import { seatMapMethods } from "@pages/admin/performanceDetails/seatMap.js";

const page = () => ({ ...seatMapMethods, _currentPerformance: { id: "p1", seatMap: {} }, _bookingsData: [],
  renderSeatMapViewerContent: vi.fn(id => `<div class="seat-map-container" data-showtime="${id}"></div>`),
  attachSeatMapTooltip: vi.fn(), attachSeatClickHandlers: vi.fn(), startBookingPolling: vi.fn(), closeContextMenu: vi.fn(),
});
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  initPanzoom.mockImplementation(() => ({ dispose: vi.fn() }));
  document.body.innerHTML = "<div id=\"seat-map-content\"></div>";
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); document.body.innerHTML = ""; });

test("cleanup cancels delayed setup before a replacement page appears", async () => {
  const view = page();
  view.renderSeatMapForShowtime("s1");
  view.cleanup();
  document.body.innerHTML = "<div class=\"seat-map-container\">Replacement page</div>";
  await vi.advanceTimersByTimeAsync(100);
  expect(view.attachSeatClickHandlers).not.toHaveBeenCalled();
  expect(initPanzoom).not.toHaveBeenCalled();
});

test("rapid showtime renders set up only the newest map", async () => {
  const view = page();
  view.renderSeatMapForShowtime("s1");
  view.renderSeatMapForShowtime("s2");
  await vi.advanceTimersByTimeAsync(100);
  expect(view.attachSeatClickHandlers).toHaveBeenCalledTimes(1);
  expect(view.attachSeatClickHandlers.mock.calls[0][0].dataset.showtime).toBe("s2");
  expect(initPanzoom).toHaveBeenCalledTimes(1);
});

test("cleanup disposes its panzoom once and clears the reference", () => {
  const view = page();
  const dispose = vi.fn();
  view._panzoomInstance = { dispose };
  view.cleanup(); view.cleanup();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(view._panzoomInstance).toBeNull();
});

test("replacing a rendered map immediately releases its resources", () => {
  const view = page();
  const dispose = vi.fn(); const destroy = vi.fn();
  view._panzoomInstance = { dispose }; view._seatMapTooltip = { destroy };
  view.renderSeatMapForShowtime("s1");
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(destroy).toHaveBeenCalledTimes(1);
});

test("removed maps cannot initialize an unrelated container", async () => {
  const view = page();
  view.renderSeatMapForShowtime("s1");
  document.getElementById("seat-map-content").innerHTML = "";
  document.body.insertAdjacentHTML("beforeend", "<div class=\"seat-map-container\">Unrelated</div>");
  await vi.advanceTimersByTimeAsync(100);
  expect(initPanzoom).not.toHaveBeenCalled();
});

test("setup initializes the exact rendered element", async () => {
  document.body.insertAdjacentHTML("afterbegin", "<div class=\"seat-map-container\">Unrelated</div>");
  const view = page();
  view.renderSeatMapForShowtime("s1");
  const container = document.querySelector("#seat-map-content .seat-map-container");
  await vi.advanceTimersByTimeAsync(100);
  expect(view.attachSeatClickHandlers.mock.calls[0][0] === container).toBe(true);
  expect(initPanzoom.mock.calls[0][0] === container).toBe(true);
});

test("setup ignores a changed performance even when its old container remains", async () => {
  const view = page();
  view.renderSeatMapForShowtime("s1");
  view._currentPerformance = { id: "p2", seatMap: {} };
  await vi.advanceTimersByTimeAsync(100);
  expect(initPanzoom).not.toHaveBeenCalled();
});
