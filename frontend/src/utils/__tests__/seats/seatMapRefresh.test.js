import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { seatMapMethods } from "@pages/admin/performanceDetails/seatMap.js";
import { renderChromeMethods } from "@pages/admin/performanceDetails/renderChrome.js";
import { bookingService } from "@services/bookingService.js";
import { performanceService } from "@services/performanceService.js";
import { SeatMapTooltip } from "../../ui/seatMapTooltip.js";
import { buildSeatStatusMap } from "../../seatStatusCalculator.js";

const original = { id: "b1", status: "confirmed", showtimeId: "s1", userName: "Old guest",
  seatTickets: [{ seatId: "hall-a1", seatLabel: "A1", ticketTypeName: "Adult", price: 25 }] };
const seatMap = { total: 2, indexMap: { "hall-a1": { sectionName: "Hall" }, "hall-a2": { sectionName: "Hall" } } };
const context = () => ({ ...renderChromeMethods, ...seatMapMethods,
  _currentPerformance: { id: "p1", seatMap }, _selectedShowtimeId: "s1", _bookingsData: [original],
  _occupiedSeatIds: [],
  _seatStatusMap: buildSeatStatusMap([original], seatMap, "s1"), _currentTicketTypes: [{ sectionName: "Hall", basePrice: 30 }],
  _selectedSeats: [], _seatFilter: null,
  updateShowtimeStats: vi.fn(), updateStatisticsPanel: vi.fn(), showContextMenu: vi.fn(),
  toggleSeatSelection: vi.fn(),
});
const seats = () => {
  document.body.innerHTML = `<div class="seat-map-container">
    <svg><g class="interactive-seat" data-full-id="HALL-A1" data-status="booked"><rect /></g>
    <g class="interactive-seat" data-full-id="hall-a2" data-status="available"><rect /></g></svg></div>`;
  return document.querySelector(".seat-map-container");
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(performanceService, "getAvailability").mockResolvedValue({ availability: { occupiedSeatIds: [] } });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

test.each([
  ["seat assignment", { seatTickets: [{ ...original.seatTickets[0], seatId: "hall-a2", seatLabel: "A2" }] }],
  ["showtime", { showtimeId: "s2" }], ["customer", { userName: "New guest" }],
  ["ticket metadata", { seatTickets: [{ ...original.seatTickets[0], ticketTypeName: "Student", price: 15 }] }],
])("detects changed %s without a booking-status change", (_name, change) => {
  expect(context().detectBookingChanges([{ ...original, ...change }])).toBe(true);
});

test("booking order and object property order alone do not trigger refresh", () => {
  const page = context();
  const second = { ...original, id: "b2" };
  page._bookingsData = [original, second];
  expect(page.detectBookingChanges([{ ...second }, Object.fromEntries(Object.entries(original).reverse())])).toBe(false);
  expect(page.detectBookingChanges([original])).toBe(true);
});

test("polling moves seat occupancy and refreshes tooltip customer metadata", async () => {
  const container = seats();
  const page = context();
  const tooltip = new SeatMapTooltip("refresh-tooltip");
  page._seatMapTooltip = tooltip;
  tooltip.attach(container, page._seatStatusMap, {});
  const updated = { ...original, userName: "New guest", seatTickets: [{ ...original.seatTickets[0], seatId: "hall-a2", seatLabel: "A2" }] };
  vi.spyOn(bookingService, "fetchBookingsByPerformance").mockResolvedValue([updated]);
  try {
    page.startBookingPolling();
    await vi.advanceTimersByTimeAsync(30000);
    const elements = container.querySelectorAll("g");
    expect([...elements].map(seat => seat.dataset.status)).toEqual(["available", "booked"]);
    expect(elements[0].style.cursor).toBe("pointer");
    expect(elements[1].style.cursor).toBe("not-allowed");
    elements[1].dispatchEvent(new window.MouseEvent("mouseenter"));
    await vi.advanceTimersByTimeAsync(150);
    expect(tooltip.tooltip.textContent).toContain("New guest");
    expect(tooltip.tooltip.textContent).not.toContain("Old guest");
  } finally { tooltip.destroy(); }
});

test("seat actions read the latest status rather than the attachment status", () => {
  const container = seats();
  const page = context();
  page.attachSeatClickHandlers(container);
  const [released, occupied] = container.querySelectorAll("g");
  released.dataset.status = "available";
  occupied.dataset.status = "booked";
  released.dispatchEvent(new window.MouseEvent("click"));
  occupied.dispatchEvent(new window.MouseEvent("click"));
  expect(page.toggleSeatSelection.mock.calls.map(call => call[0])).toEqual(["HALL-A1"]);
  expect(page.toggleSeatSelection.mock.calls[0][1] === released).toBe(true);
  occupied.dispatchEvent(new window.MouseEvent("contextmenu"));
  expect(page.showContextMenu.mock.calls[0].slice(0, 2)).toEqual(["hall-a2", "booked"]);
});

test("the last released seat refreshes statistics even when the status map is empty", () => {
  const page = context();
  page._seatStatusMap = new Map();
  page.updateStatisticsPanel = seatMapMethods.updateStatisticsPanel;
  page.renderStatisticsPanel = vi.fn(stats => `<div id="statistics-panel">${stats.available} available</div>`);
  document.body.innerHTML = "<div id=\"statistics-panel\">Old statistics</div>";
  page.updateStatisticsPanel();
  expect(document.getElementById("statistics-panel").textContent).toBe("2 available");
});


test.each(["data-full-id", "data-seat-id"])("tooltip normalizes IDs read from %s", async (attribute) => {
  document.body.innerHTML = `<div id="tooltip-fixture"><svg><g ${attribute}=" HALL-A1 " data-status="booked"></g></svg></div>`;
  const tooltip = new SeatMapTooltip("normalized-tooltip");
  try {
    const container = document.getElementById("tooltip-fixture");
    tooltip.attach(container, buildSeatStatusMap([original], seatMap, "s1"), {});
    container.querySelector("g").dispatchEvent(new window.MouseEvent("mouseenter"));
    await vi.advanceTimersByTimeAsync(150);
    expect(tooltip.tooltip.textContent).toContain("Old guest");
  } finally { tooltip.destroy(); }
});
