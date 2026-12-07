import { afterEach, beforeEach, expect, it, vi } from "vitest";
import $ from "jquery";

const { fetchBookingsByShowtime, getAll, getById, getAvailability, notify } = vi.hoisted(() => ({
  fetchBookingsByShowtime: vi.fn(), getAll: vi.fn(), getById: vi.fn(), getAvailability: vi.fn(),
  notify: { error: vi.fn(), warning: vi.fn() },
}));
vi.mock("@services/bookingService.js", () => ({ bookingService: { fetchBookingsByShowtime } }));
vi.mock("@services/performanceService.js", () => ({
  performanceService: { getAll, getById, getAvailability }, batchUpdateSeatStatus: vi.fn(),
}));
vi.mock("@utils/ui/notification.js", () => ({ notify }));
const { seatDataMethods } = await import("../seatsManagement/data.js");
const { default: SeatsManagementPage } = await import("../SeatsManagementPage.js");
let ui;
beforeEach(() => {
  vi.clearAllMocks();
  getAvailability.mockResolvedValue({ availability: { occupiedSeatIds: [] } });
  ui = {
    html: vi.fn().mockReturnThis(), addClass: vi.fn().mockReturnThis(), removeClass: vi.fn().mockReturnThis(),
    empty: vi.fn().mockReturnThis(), append: vi.fn().mockReturnThis(),
  };
  vi.stubGlobal("$", vi.fn(() => ui));
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  window.history.replaceState({}, "", "/");
});

const makePage = () => ({
  ...seatDataMethods,
  selectedPerformance: { id: 7, seatMap: {}, showtimes: [{ id: "a" }, { id: "b" }] },
  selectedShowtime: { id: "a" },
  releaseMainMap: vi.fn(),
  renderSeatMap: vi.fn(), updateStats: vi.fn(), updateURLParams: vi.fn(),
});

it.each(["resolve", "reject"])("ignores an older booking request that settles with %s", async (settle) => {
  const older = Promise.withResolvers();
  const currentBookings = [];
  fetchBookingsByShowtime.mockReturnValueOnce(older.promise).mockResolvedValueOnce(currentBookings);
  const page = makePage();
  const oldSelection = page.handleShowtimeChange({ target: { value: "0" } });
  await page.handleShowtimeChange({ target: { value: "1" } });
  older[settle](settle === "resolve" ? [] : new Error("Old request failed"));
  await oldSelection;

  expect(page.bookingsData).toBe(currentBookings);
  expect(page.renderSeatMap).toHaveBeenCalledExactlyOnceWith();
  expect(page.updateURLParams).toHaveBeenCalledExactlyOnceWith(7, "b");
  expect(notify.error).not.toHaveBeenCalled();
});

it("keeps the map cleared when bookings arrive after clearing the showtime", async () => {
  const bookings = Promise.withResolvers();
  fetchBookingsByShowtime.mockReturnValueOnce(bookings.promise);
  const page = makePage();
  const loading = page.handleShowtimeChange({ target: { value: "0" } });
  await page.handleShowtimeChange({ target: { value: "" } });
  bookings.resolve([]);
  await loading;

  expect(page.bookingsLoaded).toBe(false);
  expect(page.bookingsLoading).toBe(false);
  expect(page.bookingsData).toBeNull();
  expect(page.renderSeatMap).not.toHaveBeenCalled();
  expect(page.updateURLParams).toHaveBeenCalledExactlyOnceWith(7, null);
});

it("writes an explicit cleared showtime to the query manager", () => {
  const page = makePage();
  page.urlQueryManager = { setParams: vi.fn() };
  seatDataMethods.updateURLParams.call(page, 7, null);
  expect(page.urlQueryManager.setParams).toHaveBeenCalledExactlyOnceWith(
    { performanceId: 7, showtimeId: null }, { silent: true }
  );
});

it("keeps the latest performance when an earlier performance request finishes last", async () => {
  const earlier = Promise.withResolvers();
  const latest = { id: 9, showtimes: [{ dateTime: "2026-12-07T20:00:00Z" }] };
  getById.mockReturnValueOnce(earlier.promise).mockResolvedValueOnce(latest);
  const page = makePage();
  const oldSelection = page.handlePerformanceChange({ target: { value: "8" } });
  expect(page.selectedShowtime).toBeNull();
  await page.handlePerformanceChange({ target: { value: "9" } });
  earlier.resolve({ id: 8, showtimes: [] });
  await oldSelection;

  expect(page.selectedPerformance).toBe(latest);
  expect(page.updateURLParams).toHaveBeenCalledExactlyOnceWith(9, null);
  expect(notify.warning).not.toHaveBeenCalled();
});

it("uses the available fetch method for a successful showtime load", async () => {
  fetchBookingsByShowtime.mockResolvedValue([]);
  const page = makePage();
  await expect(page.loadBookingDataForShowtime()).resolves.toBe(true);
  expect(page.releaseMainMap).toHaveBeenCalledExactlyOnceWith();
  expect(fetchBookingsByShowtime).toHaveBeenCalledExactlyOnceWith(7, "a");
  expect(getAvailability).toHaveBeenCalledExactlyOnceWith(7, "a");
  expect(page.bookingsLoaded).toBe(true);
});

it("marks an occupancy claim that has no booking row as booked", async () => {
  fetchBookingsByShowtime.mockResolvedValue([
    { id: 1, status: "pending", showtimeId: "a", seats: [" HALL-A1 "] },
  ]);
  getAvailability.mockResolvedValue({
    availability: { occupiedSeatIds: [" hall-a1 ", "hall-a9", "", 4] },
  });
  const page = makePage();
  await expect(page.loadBookingDataForShowtime()).resolves.toBe(true);
  expect(page.seatStatusMap.get("hall-a1")).toMatchObject({ status: "reserved", booking: { id: 1 } });
  expect(page.seatStatusMap.get("hall-a9")).toEqual({ status: "booked", booking: null, seatTicket: null });
});

it.each([
  ["rejects", new Error("Unavailable")],
  ["omits occupied seats", { availability: {} }],
])("does not render a map when availability %s", async (_label, availability) => {
  fetchBookingsByShowtime.mockResolvedValue([]);
  if (availability instanceof Error) {
    getAvailability.mockRejectedValue(availability);
  } else {
    getAvailability.mockResolvedValue(availability);
  }
  const page = makePage();
  await page.handleShowtimeChange({ target: { value: "0" } });
  expect(page.bookingsLoaded).toBe(false);
  expect(page.bookingsLoading).toBe(false);
  expect(page.seatStatusMap).toEqual(new Map());
  expect(page.renderSeatMap).not.toHaveBeenCalled();
  expect(notify.error).toHaveBeenCalledWith("Failed to load booking data");
});

it("keeps actions hidden and skips seat rendering when loading fails", async () => {
  fetchBookingsByShowtime.mockRejectedValue(new Error("Unavailable"));
  const page = makePage();
  await page.handleShowtimeChange({ target: { value: "0" } });
  expect(page.bookingsLoaded).toBe(false);
  expect(page.bookingsLoading).toBe(false);
  expect(page.renderSeatMap).not.toHaveBeenCalled();
  expect(ui.removeClass).not.toHaveBeenCalled();
  expect(notify.error).toHaveBeenCalledWith("Failed to load booking data");
});

function mountSelectionControls() {
  vi.stubGlobal("$", $);
  document.body.innerHTML = `
    <select id="performanceSelect"><option value=""></option><option value="7">Performance</option></select>
    <select id="showtimeSelect"><option value=""></option><option value="0">First showtime</option></select>
    <div id="seatMapContainer"></div><div id="actionsContainer"></div>
  `;
  $("#performanceSelect").val("7");
  $("#showtimeSelect").val("0");
}

it("clears visible selection when history removes its showtime and then performance", async () => {
  mountSelectionControls();
  const page = makePage();
  page.bookingsLoaded = true;
  page.initURLQueryManager();
  try {
    window.history.replaceState({}, "", "/?performanceId=7");
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    await vi.waitFor(() => expect(page.selectedShowtime).toBeNull());
    expect($("#showtimeSelect").val()).toBe("");
    expect($("#actionsContainer").hasClass("hidden")).toBe(true);

    window.history.replaceState({}, "", "/");
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    await vi.waitFor(() => expect(page.selectedPerformance).toBeNull());
    expect($("#performanceSelect").val()).toBe("");
    expect(fetchBookingsByShowtime).not.toHaveBeenCalled();
  } finally {
    page.urlQueryManager.destroy();
  }
});

it("keeps the latest history showtime when the same performance is still loading", async () => {
  mountSelectionControls();
  const older = Promise.withResolvers();
  const performance = { id: 7, showtimes: [{ id: "a" }, { id: "b" }] };
  getById.mockReturnValueOnce(older.promise).mockResolvedValueOnce(performance);
  fetchBookingsByShowtime.mockResolvedValue([]);
  const page = makePage();
  page.selectedPerformance = null;
  page.selectedShowtime = null;
  $("#performanceSelect").val("");

  const first = page.handleURLParamsChange({ performanceId: 7, showtimeId: "a" });
  await page.handleURLParamsChange({ performanceId: 7, showtimeId: "b" });
  older.resolve(performance);
  await first;

  expect(page.selectedShowtime?.id).toBe("b");
  expect(fetchBookingsByShowtime).toHaveBeenCalledExactlyOnceWith(7, "b");
  expect(page.updateURLParams).not.toHaveBeenCalled();
});

it("removes an invalid URL selection while preserving unrelated query parameters", async () => {
  mountSelectionControls();
  window.history.replaceState({}, "", "/?filter=open&performanceId=99&showtimeId=z");
  const page = makePage();
  page.initURLQueryManager();
  try {
    await page.handleURLParamsChange(page.urlQueryManager.getParams());
    expect(page.selectedPerformance).toBeNull();
    expect(window.location.search).toBe("?filter=open");
    expect(getById).not.toHaveBeenCalled();
  } finally {
    page.urlQueryManager.destroy();
  }
});

it("does not initialize controls or append options when a discarded mount finishes", async () => {
  vi.stubGlobal("$", $);
  const older = Promise.withResolvers();
  getAll.mockReturnValueOnce(older.promise).mockResolvedValueOnce([
    { id: 7, title: "<em>Current</em>", composer: "Composer" },
  ]);
  const page = {
    ...SeatsManagementPage,
    setupEventListeners: vi.fn(),
    setupKeyboardShortcuts: vi.fn(),
  };
  document.body.innerHTML = await page.render();
  const first = page.afterRender();
  page.cleanup();

  document.body.innerHTML = await page.render();
  await page.afterRender();
  older.resolve([{ id: 5, title: "Old", composer: "Composer" }]);
  await first;

  expect(page.setupEventListeners).toHaveBeenCalledOnce();
  expect(page.setupKeyboardShortcuts).toHaveBeenCalledOnce();
  const select = document.getElementById("performanceSelect");
  expect([...select.options].map(option => option.value)).toEqual(["", "7"]);
  expect(select.options[1].textContent).toBe("<em>Current</em> - Composer");
  page.cleanup();
});
