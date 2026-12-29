import { afterEach, expect, test, vi } from "vitest";
import { detailsBookingMethods } from "@components/admin/performanceDetailsView/bookings.js";
import { detailsSeatMapMethods } from "@components/admin/performanceDetailsView/seatMap.js";
import { renderChromeMethods } from "@pages/admin/performanceDetails/renderChrome.js";
import { showtimeBookingMethods } from "@pages/admin/performanceDetails/showtimeBookings.js";
import { seatMapMethods } from "@pages/admin/performanceDetails/seatMap.js";
import { bookingService } from "@services/bookingService.js";
import { performanceService } from "@services/performanceService.js";

const variants = [
  ["component", detailsBookingMethods, "renderShowtimeSelector"],
  ["page", { ...renderChromeMethods, ...showtimeBookingMethods }, "renderShowtimesList"],
];
const contextFor = (methods, ids = [0, 1]) => ({
  ...methods,
  _currentShowtimes: ids.map(id => ({ id, dateTime: "2027-01-01T12:00:00Z" })),
  _currentPerformance: { capacityPerShowtime: 2, seatMap: { total: 2 } },
  _bookingsData: [], _bookingsLoaded: true, _selectedShowtimeId: null,
  renderSeatMapForShowtime: vi.fn(() => "Seat map"),
  announceToScreenReader: vi.fn(),
});

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

test.each(variants)("%s selection never removes the availability icon and moves its indicator", (_name, methods, render) => {
  const context = contextFor(methods);
  document.body.innerHTML = context[render]() + "<div id=\"seat-map-viewer-container\"></div>";
  const buttons = [...document.querySelectorAll(".showtime-item")];
  if (render === "renderShowtimesList") { context.attachShowtimeHandlers(); }
  else { context.attachShowtimeHandlers(document.body); }
  buttons[0].click();
  buttons[1].click();
  for (const [index, button] of buttons.entries()) {
    expect(button.querySelector(".text-green-600.fa-check-circle")).not.toBeNull();
    const indicator = button.querySelector("[data-showtime-selection]");
    expect(indicator).not.toBeNull();
    expect(indicator.classList.contains("hidden")).toBe(index !== 1);
  }
  expect(context._selectedShowtimeId).toBe("1");
  expect(context.renderSeatMapForShowtime).toHaveBeenLastCalledWith("1");
});

test.each(variants)("%s selection survives DOM string conversion of numeric zero", (_name, methods, render) => {
  const context = contextFor(methods);
  context._selectedShowtimeId = "0";
  document.body.innerHTML = context[render]();
  const buttons = [...document.querySelectorAll(".showtime-item")];
  expect(buttons[0].classList.contains("border-indigo-500")).toBe(true);
  expect(buttons[1].classList.contains("border-indigo-500")).toBe(false);
});

test.each(variants)("%s showtime IDs remain inside their data attribute", (_name, methods, render) => {
  const id = "showtime\" data-injected=\"yes";
  const context = contextFor(methods, [id]);
  document.body.innerHTML = context[render]();
  expect(document.querySelector("[data-injected]")).toBeNull();
  expect(document.querySelector(".showtime-item").getAttribute("data-showtime-id")).toBe(id);
});

test("component content renders the selected numeric-zero showtime", () => {
  const context = contextFor(detailsBookingMethods);
  context._selectedShowtimeId = 0;
  document.body.innerHTML = "<div id=\"seat-map-content\"></div>";
  context.renderSeatMapContent();
  expect(context.renderSeatMapForShowtime).toHaveBeenCalledExactlyOnceWith(0);
  expect(document.getElementById("seat-map-viewer-container").textContent.trim()).toBe("Seat map");
});


test("page booking load preserves a numeric-zero showtime viewer", async () => {
  vi.spyOn(bookingService, "fetchBookingsByPerformance").mockResolvedValue([]);
  const context = { ...contextFor(showtimeBookingMethods), _bookingsCache: new Map(), _cacheTTL: 30000,
    updateShowtimeStats: vi.fn(), _selectedShowtimeId: 0 };
  context._currentPerformance.id = "p1";
  document.body.innerHTML = "<div id=\"seat-map-content\">Seat map</div>";
  await context.loadBookingData(0, 0);
  expect(context._bookingsLoaded).toBe(true);
  expect(document.getElementById("seat-map-content").textContent).toBe("Seat map");
});

test("page booking load records an occupancy claim for every showtime", async () => {
  vi.spyOn(bookingService, "fetchBookingsByPerformance").mockResolvedValue([]);
  vi.spyOn(performanceService, "getAvailability").mockResolvedValue({
    availability: { showtimes: [{ id: 0, occupiedSeatIds: [" HALL-A9 "] }, { id: 1, occupiedSeatIds: [] }] },
  });
  const context = { ...contextFor(showtimeBookingMethods), _bookingsCache: new Map(), _cacheTTL: 30000,
    updateShowtimeStats: vi.fn(), renderLoadingState: () => "", renderSeatMapError: vi.fn(),
    _selectedShowtimeId: 0, _bookingsLoaded: false, _bookingsData: null };
  context._currentPerformance.id = "p1";
  document.body.innerHTML = "<div id=\"seat-map-content\">Seat map</div>";
  await context.loadBookingData(0, 0);
  expect(context._occupiedByShowtime.get("0")).toEqual(["hall-a9"]);
  expect(context._occupiedByShowtime.get("1")).toEqual([]);
  expect(performanceService.getAvailability).toHaveBeenCalledExactlyOnceWith("p1");
});

test("page polling refreshes a numeric-zero showtime", async () => {
  vi.useFakeTimers();
  vi.spyOn(performanceService, "getAvailability").mockResolvedValue({ availability: { occupiedSeatIds: [] } });
  const fetch = vi.spyOn(bookingService, "fetchBookingsByPerformance").mockResolvedValue([]);
  const context = { ...contextFor(seatMapMethods), _selectedShowtimeId: 0, _occupiedSeatIds: [],
    detectBookingChanges: vi.fn(() => false) };
  context._currentPerformance.id = "p1";
  context.startBookingPolling();
  await vi.advanceTimersByTimeAsync(30000);
  expect(fetch).toHaveBeenCalledExactlyOnceWith("p1", { maxRetries: 1, retryDelay: 500 });
  clearInterval(context._pollingInterval);
});

test("component showtime counts include an occupancy claim with no booking", () => {
  const context = contextFor(detailsBookingMethods);
  context._bookingsData = [{ status: "pending", showtimeId: null, seats: ["hall-a1"] }];
  context._currentPerformance = { seatMap: { total: 4 } };
  context._currentShowtimes = [{ id: "a", dateTime: "2027-01-01T12:00:00Z" }];
  context.calculateTotalSeatsFromSeatMap = () => 4;
  context._occupiedByShowtime = new Map([["a", ["hall-a2"]]]);
  document.body.innerHTML = context.renderShowtimeSelector();
  expect(document.body.textContent).toContain("Booked: 2");
  expect(document.body.textContent).toContain("Available: 2");
});

test("component seat map marks an occupancy claim that has no booking row", () => {
  const context = {
    ...detailsSeatMapMethods,
    _currentPerformance: { seatMap: { rows: 1, seats: 1 } },
    _occupiedByShowtime: new Map([["a", ["hall-a2"]]]),
    attachSeatTooltipHandlers: () => {},
  };
  context.renderSeatMapViewer("a", []);
  expect(context._seatStatusMap.get("hall-a2")).toEqual({ status: "booked", booking: null, seatTicket: null });
});
