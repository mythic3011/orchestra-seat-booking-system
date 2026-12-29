import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { panzoom } = vi.hoisted(() => ({ panzoom: vi.fn() }));
vi.mock("@utils/panzoomSeatMap.js", () => ({ initSeatMapPanzoom: panzoom }));
import { SeatMapViewer } from "@components/booking/SeatMapViewer.js";
import { SeatMap } from "@components/booking/SeatMap.js";
import { getSeatColor } from "../../seatStatusCalculator.js";
let viewers;
const performance = { seatMap: { rows: 1, seats: 2, total: 2, indexMap: { a1: {}, a2: {} } } };
const create = (options = {}) => {
  const viewer = new SeatMapViewer({ containerId: "viewer", performance, enablePanzoom: false, ...options });
  viewers.push(viewer); return viewer;
};
beforeEach(() => {
  vi.useFakeTimers(); viewers = []; panzoom.mockReset(); panzoom.mockImplementation(() => ({ dispose: vi.fn() }));
  document.body.innerHTML = "<div id=\"viewer\"></div><div id=\"other\"></div>";
  vi.spyOn(SeatMap, "generateWithDetails").mockImplementation(() => "<svg><g class=\"interactive-seat\" data-full-id=\"a1\" data-status=\"available\"></g></svg>");
});
afterEach(() => { viewers.forEach(viewer => viewer.destroy()); vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

test("numeric showtime zero selects only its assigned bookings", async () => {
  const viewer = create({ showtimeId: 0, bookings: [
    { id: "b1", status: "confirmed", showtimeId: 0, seats: ["a1"] },
    { id: "b2", status: "confirmed", showtimeId: 1, seats: ["a2"] },
  ] });
  await viewer.render();
  expect(viewer.getSeatStatusMap().has("a1")).toBe(true);
  expect(viewer.getSeatStatusMap().has("a2")).toBe(false);
});

test("each viewer owns a separate tooltip element", async () => {
  const first = create(); const second = create({ containerId: "other" });
  await first.render(); await second.render();
  expect(first.tooltipInstance.tooltip === second.tooltipInstance.tooltip).toBe(false);
  expect(document.getElementById("[object Object]")).toBeNull();
  first.destroy();
  expect(second.tooltipInstance.tooltip.isConnected).toBe(true);
});

test("destroy cancels delayed panzoom before a replacement render", async () => {
  const viewer = create({ enablePanzoom: true }); await viewer.render(); viewer.destroy();
  document.getElementById("viewer").innerHTML = "<div class=\"seat-map-container\">Replacement</div>";
  await vi.advanceTimersByTimeAsync(100);
  expect(panzoom).not.toHaveBeenCalled();
});

test("rapid renders initialize only the newest exact container", async () => {
  const viewer = create({ enablePanzoom: true }); await viewer.render(); await viewer.render();
  const element = document.querySelector("#viewer .seat-map-container");
  await vi.advanceTimersByTimeAsync(100);
  expect(panzoom).toHaveBeenCalledTimes(1);
  expect(panzoom.mock.calls[0][0] === element).toBe(true);
});

test("container IDs need not be CSS selectors", async () => {
  const element = document.getElementById("viewer"); element.id = "viewer:one[map]";
  const viewer = create({ containerId: element.id });
  await expect(viewer.render()).resolves.toBeUndefined();
  expect(viewer.tooltipInstance).not.toBeNull();
});

test("hover-only callbacks attach and destruction releases their listeners", async () => {
  const hover = vi.fn(); const viewer = create({ onSeatHover: hover }); await viewer.render();
  const seat = document.querySelector("#viewer g");
  seat.dispatchEvent(new window.MouseEvent("mouseenter"));
  expect(hover).toHaveBeenCalledTimes(1);
  viewer.destroy(); seat.dispatchEvent(new window.MouseEvent("mouseenter"));
  expect(hover).toHaveBeenCalledTimes(1);
});

test("reattaching callbacks does not accumulate listeners and uses current seat state", async () => {
  const click = vi.fn(); const viewer = create({ onSeatClick: click }); await viewer.render();
  const container = document.querySelector("#viewer .seat-map-container");
  viewer.attachSeatClickHandlers(container);
  viewer.seatStatusMap.set("a1", { status: "booked" });
  container.querySelector("g").dispatchEvent(new window.MouseEvent("click"));
  expect(click).toHaveBeenCalledTimes(1);
  expect(click.mock.calls[0][0].status).toBe("booked");
});

test("legacy simple-seat IDs reach callbacks", async () => {
  SeatMap.generateWithDetails.mockImplementation(() => "<svg><g class=\"interactive-seat\" data-seat-id=\"A1\"></g></svg>");
  const click = vi.fn(); const viewer = create({ onSeatClick: click }); await viewer.render();
  document.querySelector("#viewer g").dispatchEvent(new window.MouseEvent("click"));
  expect(click).toHaveBeenCalledTimes(1); expect(click.mock.calls[0][0].seatId).toBe("A1");
});

test("invalid replacement data releases resources and stale status details", async () => {
  const viewer = create({ enablePanzoom: true }); await viewer.render(); await vi.advanceTimersByTimeAsync(100);
  const controller = viewer.panzoomInstance; const tooltip = viewer.tooltipInstance;
  viewer.performance = null; await viewer.render();
  expect(controller.dispose).toHaveBeenCalledTimes(1);
  expect(tooltip.tooltip).toBeNull(); expect(viewer.getSeatStatusMap()).toBeNull(); expect(viewer.getSeatDetails()).toBeNull();
});

test("public error messages stay literal", () => {
  const viewer = create(); const message = "<img data-injected src=x> & \"Unavailable\"";
  document.getElementById("viewer").innerHTML = viewer.renderError(message);
  expect(document.querySelector("[data-injected]")).toBeNull();
  expect(document.getElementById("viewer").textContent).toContain(message);
});

test("feature-disabled rendering creates no tooltip or panzoom", async () => {
  const viewer = create({ enablePanzoom: false, enableTooltip: false }); await viewer.render();
  await vi.advanceTimersByTimeAsync(100);
  expect(viewer.tooltipInstance).toBeNull(); expect(panzoom).not.toHaveBeenCalled();
});


test.each(["updateSelectedSeats", "updateBookings", "updateShowtime"])("%s returns render completion and failure", async method => {
  const viewer = create(); const failure = new Error("fixture render failure");
  const result = Promise.reject(failure); result.catch(() => {});
  vi.spyOn(viewer, "render").mockReturnValue(result);
  const returned = viewer[method](method === "updateShowtime" ? 0 : []);
  expect(returned === result).toBe(true);
  await expect(returned).rejects.toThrow(failure);
});

test.each([false, true])("real simple SVG uses booking status with indexMap=%s", async indexed => {
  SeatMap.generateWithDetails.mockRestore();
  const click = vi.fn();
  const seatMap = { rows: 1, seats: 2, ...(indexed ? { indexMap: { a1: {}, a2: {} } } : {}) };
  const viewer = create({ performance: { seatMap }, onSeatClick: click, showtimeId: 0,
    bookings: [{ id: "b1", showtimeId: 0, status: "confirmed", seatTickets: [{ seatId: "A1", seatLabel: "A1", price: 25 }] }] });
  await viewer.render();
  const seat = document.querySelector("#viewer [data-seat-id=\"A1\"]");
  expect(seat.querySelector("rect").getAttribute("fill")).toBe(getSeatColor("booked"));
  seat.dispatchEvent(new window.MouseEvent("click"));
  expect(click.mock.calls[0][0].status).toBe("booked");
  expect(click.mock.calls[0][0].seatDetail.seatTicket.price).toBe(25);
});

test("an occupancy claim with no booking row stays booked and a pending booking stays reserved", async () => {
  const viewer = create({ showtimeId: 0, occupiedSeatIds: [" A2 ", "a1"], bookings: [
    { id: "b1", status: "pending", showtimeId: 0, seats: ["a1"] },
  ] });
  await viewer.render();
  expect(viewer.getSeatStatusMap().get("a1")).toMatchObject({ status: "reserved", booking: { id: "b1" } });
  expect(viewer.getSeatStatusMap().get("a2")).toEqual({ status: "booked", booking: null, seatTicket: null });
  await viewer.updateOccupiedSeats(["a3"]);
  expect(viewer.getSeatStatusMap().has("a2")).toBe(false);
  expect(viewer.getSeatStatusMap().get("a3")).toEqual({ status: "booked", booking: null, seatTicket: null });
});
