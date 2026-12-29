import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { setup, attach, dispose, destroy, generate } = vi.hoisted(() => ({
  setup: vi.fn(), attach: vi.fn(), dispose: vi.fn(), destroy: vi.fn(), generate: vi.fn(),
}));
vi.mock("@utils/panzoomSeatMap.js", () => ({ initSeatMapPanzoom: setup }));
vi.mock("@utils/ui/seatMapTooltip.js", () => ({
  SeatMapTooltip: class {
    attach = attach;
    destroy = destroy;
  },
}));
vi.mock("@components/booking/SeatMap.js", () => ({ SeatMap: { generateFromLayout: generate } }));
import { seatMapViewMethods } from "../../../pages/admin/seatsManagement/map.js";

const root = () => document.getElementById("seatMapContainer");
const view = () => ({
  ...seatMapViewMethods,
  selectedShowtime: { seatLayout: { rows: 1, seatsPerRow: 1 } },
  selectedPerformance: {},
  generateSeatMapSVG: () => "<svg></svg>",
  updateLegend: vi.fn(),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal("$", $);
  setup.mockReturnValue({ dispose });
  generate.mockReturnValue("<svg></svg>");
  document.body.innerHTML = "<div id=\"seatMapContainer\"></div>";
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

test("render binds the exact map and a replacement releases the earlier resources", () => {
  const page = view();
  page.renderSeatMap();
  expect(setup.mock.calls[0][0] === root()).toBe(true);
  expect(attach.mock.calls[0][0] === root()).toBe(true);
  page.renderSeatMap();
  expect(setup).toHaveBeenCalledTimes(2);
  expect(dispose).toHaveBeenCalledOnce();
  expect(destroy).toHaveBeenCalledOnce();
  expect(page.selectedShowtime.seatDetails.A1.status).toBe("available");
});

test("cleanup leaves no delayed work that can bind a replacement map", () => {
  const page = view();
  const oldRoot = root();
  page.renderSeatMap();
  page.releaseMainMap?.();
  page.releaseMainMap?.();
  oldRoot.replaceWith(oldRoot.cloneNode(false));
  vi.advanceTimersByTime(100);
  expect(setup).toHaveBeenCalledOnce();
  expect(setup.mock.calls[0][0] === oldRoot).toBe(true);
  expect(dispose).toHaveBeenCalledOnce();
  expect(destroy).toHaveBeenCalledOnce();
});

test("sectioned view passes authoritative status to the map and tooltip", () => {
  const page = view();
  page.selectedPerformance = {
    venue: { layout: { sections: [{ name: "Main" }] } },
    seatMap: { indexMap: { "main-a1": { sectionName: "Main" } } },
  };
  page.selectedShowtime.seatDetails = { "main-a1": { status: "available", sectionIndex: 0 } };
  page.seatStatusMap = new Map([["main-a1", { status: "blocked" }]]);
  page.renderSeatMap();
  const details = generate.mock.calls[0][1];
  expect(details["main-a1"].status).toBe("blocked");
  expect(attach.mock.calls[0][2]).toBe(details);
});
