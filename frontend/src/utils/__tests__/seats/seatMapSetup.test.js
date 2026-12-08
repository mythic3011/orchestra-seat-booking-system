import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { initPanzoom } = vi.hoisted(() => ({ initPanzoom: vi.fn() }));
vi.mock("@utils/panzoomSeatMap.js", () => ({ initSeatMapPanzoom: initPanzoom }));
import { seatMapMethods } from "@pages/admin/performanceDetails/seatMap.js";
import { performanceService } from "@services/performanceService.js";
import { SeatMap } from "@components/booking/SeatMap.js";

const page = () => ({ ...seatMapMethods, _currentPerformance: { id: "p1", seatMap: {} }, _bookingsData: [],
  renderSeatMapViewerContent: vi.fn(id => `<div class="seat-map-container" data-showtime="${id}"></div>`),
  attachSeatMapTooltip: vi.fn(), attachSeatClickHandlers: vi.fn(), startBookingPolling: vi.fn(), closeContextMenu: vi.fn(),
});
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  vi.spyOn(performanceService, "getAvailability").mockResolvedValue({ availability: { occupiedSeatIds: [] } });
  initPanzoom.mockImplementation(() => ({ dispose: vi.fn() }));
  document.body.innerHTML = "<div id=\"seat-map-content\"></div>";
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

test("sectioned rendering and its tooltip share pricing across legacy and empty rows", () => {
  const seatMap = { indexMap: {
    "stalls-a1": { sectionName: "Stalls", tier: "standard" },
    "balcony-a1": { sectionName: "Balcony", tier: "balcony" },
  } };
  const pricingSections = [null, { tier: "standard", basePrice: 80 },
    { sectionName: "Stalls", basePrice: 90 }, { name: "Balcony", basePrice: 60 }];
  const sectionDetails = vi.spyOn(SeatMap, "generateFromLayout").mockReturnValue("<svg></svg>");
  const view = {
    ...seatMapMethods,
    _currentPerformance: { seatMap, pricingSections, updatedAt: "2026-12-07" },
    _currentVenue: { layout: { sections: [{ name: "Stalls" }, { name: "Balcony" }] } },
    _currentTicketTypes: pricingSections,
    _seatStatusMap: new Map([["stalls-a1", { status: "blocked" }]]),
    _seatMapTooltip: { attach: vi.fn() },
    calculateStatistics: vi.fn(),
    renderStatisticsPanel: vi.fn(),
  };

  expect(view.renderSectionedSeatMap(seatMap)).toContain("<svg></svg>");
  view.attachSeatMapTooltip(document.createElement("div"));
  const [, rendered] = sectionDetails.mock.calls[0];
  const [, , tooltip] = view._seatMapTooltip.attach.mock.calls[0];
  expect(rendered).toEqual(tooltip);
  expect(rendered["stalls-a1"]).toMatchObject({ price: 80, status: "blocked", updatedAt: "2026-12-07" });
  expect(rendered["balcony-a1"].price).toBe(60);
});

test("the simple map renders when its first pricing row is empty", () => {
  const renderMap = vi.spyOn(SeatMap, "generateStatic").mockReturnValue("<svg></svg>");
  const view = {
    ...seatMapMethods,
    _currentPerformance: { pricingSections: [null] },
    _seatStatusMap: new Map(),
    calculateStatistics: vi.fn(),
    renderStatisticsPanel: vi.fn(),
  };

  expect(view.renderSimpleSeatMap({ rows: 1, seatsPerRow: 1 })).toContain("<svg></svg>");
  expect(renderMap.mock.calls[0][2].A1).toMatchObject({ status: "available", price: 0 });
});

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
  await view.renderSeatMapForShowtime("s1");
  document.getElementById("seat-map-content").innerHTML = "";
  document.body.insertAdjacentHTML("beforeend", "<div class=\"seat-map-container\">Unrelated</div>");
  await vi.advanceTimersByTimeAsync(100);
  expect(initPanzoom).not.toHaveBeenCalled();
});

test("setup initializes the exact rendered element", async () => {
  document.body.insertAdjacentHTML("afterbegin", "<div class=\"seat-map-container\">Unrelated</div>");
  const view = page();
  await view.renderSeatMapForShowtime("s1");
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

test("a showtime map marks an occupancy claim that has no booking", async () => {
  performanceService.getAvailability.mockResolvedValue({
    availability: { occupiedSeatIds: [" HALL-A2 ", "hall-a2"] },
  });
  const view = page();
  view._bookingsData = [{ id: "b1", status: "pending", showtimeId: "s1", seats: ["hall-a1"] }];
  view._currentPerformance = { id: "p1", seatMap: { rows: 1, seatsPerRow: 1, total: 2 } };
  view.renderSeatMapViewerContent = seatMapMethods.renderSeatMapViewerContent;
  view.renderSimpleSeatMap = () => "<div class=\"seat-map-container\"></div>";
  await view.renderSeatMapForShowtime("s1");
  expect(view._seatStatusMap.get("hall-a1")).toMatchObject({ status: "reserved", booking: { id: "b1" } });
  expect(view._seatStatusMap.get("hall-a2")).toEqual({ status: "booked", booking: null, seatTicket: null });
  expect(view._occupiedSeatIds).toEqual(["hall-a2"]);
});

test("a failed availability response does not render a booking-only map", async () => {
  performanceService.getAvailability.mockRejectedValue(new Error("unavailable"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const view = page();
  view.renderSeatMapError = vi.fn();
  await view.renderSeatMapForShowtime("s1");
  expect(view.renderSeatMapViewerContent).not.toHaveBeenCalled();
  expect(view.renderSeatMapError).toHaveBeenCalledOnce();
  expect(view.startBookingPolling).not.toHaveBeenCalled();
});
