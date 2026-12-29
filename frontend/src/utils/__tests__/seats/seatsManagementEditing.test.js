import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { update, updateInventory, getById, getAvailability, fetchBookings, fire, getPopup, notify, panzoom, dispose, tooltipDestroy } = vi.hoisted(() => ({
  update: vi.fn(),
  updateInventory: vi.fn(),
  getById: vi.fn(),
  getAvailability: vi.fn(),
  fetchBookings: vi.fn(),
  fire: vi.fn(),
  getPopup: vi.fn(),
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
  panzoom: vi.fn(),
  dispose: vi.fn(),
  tooltipDestroy: vi.fn(),
}));
vi.mock("@services/performanceService.js", () => ({
  performanceService: { update, getById, getAvailability },
  batchUpdateSeatStatus: updateInventory,
}));
vi.mock("@services/bookingService.js", () => ({
  bookingService: { fetchBookingsByShowtime: fetchBookings },
}));
vi.mock("sweetalert2", () => ({ default: { fire, getPopup, close: vi.fn() } }));
vi.mock("@utils/ui/notification.js", () => ({ notify }));
vi.mock("@utils/panzoomSeatMap.js", () => ({ initSeatMapPanzoom: panzoom }));
vi.mock("@utils/ui/seatMapTooltip.js", () => ({
  SeatMapTooltip: class { attach() {} destroy() { tooltipDestroy(); } },
}));
import { closeModal } from "@components/Modal.js";
import { SeatMap } from "@components/booking/SeatMap.js";
import { seatEditingMethods } from "../../../pages/admin/seatsManagement/editing.js";
import { seatDataMethods } from "../../../pages/admin/seatsManagement/data.js";
import { getSectionColor } from "@utils/colors.js";
import { keyboard } from "@utils/ui/keyboard.js";

let page;
const modal = () => document.getElementById("editSeatsModal");
const click = id => modal().querySelector(`#${id}`).click();
const edit = async () => {
  await page.editSeats();
  modal().querySelector(".interactive-seat").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  modal().querySelector("#status-select").value = "blocked";
  click("apply-btn");
};

beforeEach(() => {
  vi.stubGlobal("$", $);
  $.fx.off = true;
  vi.useFakeTimers();
  vi.clearAllMocks();
  update.mockReset().mockResolvedValue({});
  updateInventory.mockReset().mockResolvedValue({});
  getById.mockReset();
  getAvailability.mockReset().mockResolvedValue({ availability: { occupiedSeatIds: [] } });
  fetchBookings.mockReset().mockResolvedValue([]);
  fire.mockReset();
  getPopup.mockReset();
  panzoom.mockReturnValue({ dispose });
  document.body.innerHTML = "<div id=\"seatMapContainer\"></div>";
  const showtime = { id: "s1", seatLayout: { rows: 1, seatsPerRow: 1 }, seatDetails: { A1: { status: "available" } } };
  page = {
    ...seatEditingMethods,
    releaseMainMap: vi.fn(),
    selectedShowtime: showtime,
    selectedPerformance: { id: "p1", title: "Performance", showtimes: [showtime, { id: "s2" }] },
    getSeatTypes: () => [{ value: "blocked", label: "Blocked" }],
    generateInteractiveSeatMap: vi.fn(() => "<svg><g class=\"interactive-seat\" data-seat-id=\"A1\"></g></svg>"),
    renderSeatMap: vi.fn(),
    updateStats: vi.fn(),
  };
});

afterEach(() => {
  page.cleanup();
  document.body.innerHTML = "";
  vi.clearAllTimers();
  vi.useRealTimers();
  $.fx.off = false;
  vi.unstubAllGlobals();
});

test("statistics use the selected showtime capacity and canonical blocked seats", () => {
  document.body.insertAdjacentHTML("beforeend", `
    <span id="totalSeats"></span><span id="availableSeats"></span>
    <span id="blockedSeats"></span><div id="dynamicStats"></div>
  `);
  page.selectedShowtime.totalSeats = 5;
  page.selectedShowtime.seatDetails.A1.status = "blocked";
  page.selectedPerformance.totalSeats = 10;
  page.selectedPerformance.seatMap = { indexMap: { a1: {}, a2: {}, a3: {}, a4: {}, a5: {} } };
  page.seatStatusMap = new Map([
    ["a2", { status: "blocked" }], ["a3", { status: "booked" }], ["a4", { status: "reserved" }],
  ]);

  seatEditingMethods.updateStats.call(page);

  expect($("#totalSeats").text()).toBe("5");
  expect($("#availableSeats").text()).toBe("2");
  expect($("#blockedSeats").text()).toBe("1");
  expect($("#dynamicStats").text()).toContain("40%");
});

test("legacy statistics count overlapping live status and configured blocks once", () => {
  document.body.insertAdjacentHTML("beforeend", `
    <span id="totalSeats"></span><span id="availableSeats"></span><span id="blockedSeats"></span>
  `);
  page.selectedShowtime.seatLayout.seatsPerRow = 3;
  page.selectedShowtime.seatDetails = { A1: { status: "blocked" }, A2: { status: "blocked" } };
  page.seatStatusMap = new Map([["a1", { status: "booked" }]]);

  seatEditingMethods.updateStats.call(page);

  expect($("#totalSeats").text()).toBe("3");
  expect($("#availableSeats").text()).toBe("1");
  expect($("#blockedSeats").text()).toBe("1");
});

test("click selection preserves the SVG, pan and zoom, and the original seat styling", async () => {
  page.generateInteractiveSeatMap.mockReturnValue(
    "<svg><g class=\"interactive-seat\" data-seat-id=\"A1\"><rect fill=\"pink\" stroke=\"white\" stroke-width=\"1\"/></g></svg>"
  );
  await page.editSeats();
  const seat = modal().querySelector(".interactive-seat");
  const marker = seat.querySelector("rect");
  const count = modal().querySelector("#modal-selected-count");

  $(seat).trigger("click");
  expect(count.textContent).toBe("1");
  expect(modal().querySelector(".interactive-seat")).toBe(seat);
  expect(marker.style.fill).not.toBe("");
  expect(marker.style.strokeWidth).toBe("3");

  $(seat).trigger("click");
  expect(count.textContent).toBe("0");
  expect(marker.style.fill).toBe("");
  expect(marker.style.strokeWidth).toBe("");
  expect(marker.getAttribute("fill")).toBe("pink");
  expect(marker.getAttribute("stroke")).toBe("white");
  expect(page.generateInteractiveSeatMap).toHaveBeenCalledOnce();
  expect(panzoom).toHaveBeenCalledOnce();
  expect(dispose).not.toHaveBeenCalled();
});

test("bulk selection updates only visible eligible seats and redraws once when changes are applied", async () => {
  page.selectedShowtime.seatDetails.A2 = { status: "available" };
  page.selectedShowtime.seatDetails.A3 = { status: "available" };
  page.selectedShowtime.seatDetails.B1 = { status: "available" };
  page.seatStatusMap = new Map([["a2", { status: "booked" }], ["a3", { status: "reserved" }]]);
  page.generateInteractiveSeatMap.mockReturnValue(
    "<svg>" + ["A1", "A2", "A3"].map(id =>
      `<g class="interactive-seat" data-seat-id="${id}"><rect/></g>`
    ).join("") + "</svg>"
  );
  await page.editSeats();
  const count = modal().querySelector("#modal-selected-count");
  $(modal()).find("[data-seat-id=A2]").trigger("click");
  expect(count.textContent).toBe("0");

  click("select-all");
  expect(count.textContent).toBe("1");
  click("clear-all");
  expect(count.textContent).toBe("0");
  expect(page.generateInteractiveSeatMap).toHaveBeenCalledOnce();
  expect(panzoom).toHaveBeenCalledOnce();

  click("select-all");
  modal().querySelector("#status-select").value = "blocked";
  click("apply-btn");
  expect(count.textContent).toBe("0");
  expect(page.generateInteractiveSeatMap).toHaveBeenCalledTimes(2);
  expect(page.generateInteractiveSeatMap.mock.lastCall[2]).toEqual({
    A1: { status: "blocked" },
    A2: { status: "available" },
    A3: { status: "available" },
    B1: { status: "available" },
  });
});

test("a legacy pricing section keeps its catalog index in the legend and saved seat", async () => {
  const label = "Balcony <Upper>";
  const pricing = [null, { tier: "unlisted" }, { section: label }];
  page.selectedPerformance.pricingSections = pricing;
  page.getSeatTypes = seatDataMethods.getSeatTypes;
  page.getSectionColor = getSectionColor;

  await page.editSeats();
  const select = modal().querySelector("#status-select");
  const option = [...select.options].find(item => item.dataset.sectionIndex);
  expect(option.value).toBe("section-2");
  expect(option.textContent).toBe(label);

  const legend = document.createElement("div");
  legend.innerHTML = SeatMap.createLegend(pricing, false);
  expect(legend.querySelector("span").textContent).toBe(label);
  expect(legend.querySelector("[style]").style.backgroundColor).toBe(getSectionColor(2));

  modal().querySelector(".interactive-seat").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  select.value = option.value;
  click("apply-btn");
  click("save-seats-btn");
  await vi.advanceTimersByTimeAsync(0);

  expect(update.mock.calls[0][1].showtimes[0].seatDetails.A1).toEqual({ status: "assigned", sectionIndex: 2 });
});

test("Cancel discards the applied draft without issuing a request", async () => {
  await edit();
  closeModal("editSeatsModal");
  expect(page.selectedShowtime.seatDetails.A1.status).toBe("available");
  expect(update).not.toHaveBeenCalled();
});

test("a failed save preserves live state and lets the same draft be retried", async () => {
  update.mockRejectedValueOnce(new Error("unavailable"));
  await edit();
  notify.success.mockClear();
  click("save-seats-btn");
  await vi.advanceTimersByTimeAsync(0);
  expect(page.selectedShowtime.seatDetails.A1.status).toBe("available");
  expect(modal()).toBeTruthy();
  expect(notify.error).toHaveBeenCalledOnce();
  expect(notify.success).not.toHaveBeenCalled();
  expect(page.renderSeatMap).not.toHaveBeenCalled();
  click("save-seats-btn");
  await vi.advanceTimersByTimeAsync(0);
  expect(update).toHaveBeenCalledTimes(2);
  expect(page.selectedShowtime.seatDetails.A1.status).toBe("blocked");
  expect(modal()).toBeNull();
});

test("a pending save sends the draft once and commits only after success", async () => {
  let finish;
  update.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await edit();
  click("save-seats-btn");
  if (modal()) {click("save-seats-btn");}
  expect(update).toHaveBeenCalledExactlyOnceWith("p1", {
    showtimes: [
      { ...page.selectedShowtime, seatDetails: { A1: { status: "blocked" } } },
      { id: "s2" },
    ],
  });
  expect(page.selectedShowtime.seatDetails.A1.status).toBe("available");
  finish({});
  await vi.advanceTimersByTimeAsync(0);
  expect(page.selectedShowtime.seatDetails.A1.status).toBe("blocked");
  expect(page.renderSeatMap).toHaveBeenCalledOnce();
});

test("closing before a delayed setup cannot attach to replacement markup", async () => {
  await edit();
  closeModal("editSeatsModal");
  const calls = panzoom.mock.calls.length;
  document.body.insertAdjacentHTML("beforeend", "<div id=\"interactive-map\"></div>");
  await vi.advanceTimersByTimeAsync(100);
  expect(panzoom).toHaveBeenCalledTimes(calls);
  expect(tooltipDestroy).toHaveBeenCalledOnce();
});

test("indexed availability is stored in showtime inventory before the layout write", async () => {
  const seatId = "main-a1";
  page.selectedPerformance.venue = { layout: { sections: [{ name: "Main" }] } };
  page.selectedPerformance.seatMap = { indexMap: { [seatId]: { sectionName: "Main" } }, blockedSeats: { s1: [] } };
  page.seatStatusMap = new Map();
  page.getSeatTypes = () => [{ value: "blocked", label: "Blocked" }, { value: "available", label: "Available" }];
  page.generateInteractiveSeatMap.mockReturnValue(
    `<svg><g class="interactive-seat" data-full-id="${seatId}"><rect></rect></g></svg>`
  );
  await page.editSeats();
  $(modal()).find(".interactive-seat").trigger("click");
  modal().querySelector("#status-select").value = "blocked";
  click("apply-btn");
  click("save-seats-btn");
  await vi.advanceTimersByTimeAsync(0);
  expect(updateInventory).toHaveBeenCalledExactlyOnceWith("p1", "s1", [seatId], "blocked");
  expect(update.mock.invocationCallOrder[0]).toBeGreaterThan(updateInventory.mock.invocationCallOrder[0]);
  expect(page.selectedPerformance.seatMap.blockedSeats.s1).toEqual([seatId]);
  expect(page.seatStatusMap.get(seatId).status).toBe("blocked");
});

test("an inventory rejection leaves the seat layout unchanged", async () => {
  const seatId = "main-a1";
  const details = page.selectedShowtime.seatDetails;
  page.selectedPerformance.venue = { layout: { sections: [{ name: "Main" }] } };
  page.selectedPerformance.seatMap = { indexMap: { [seatId]: {} }, blockedSeats: { s1: [] } };
  page.seatStatusMap = new Map();
  page.getSeatTypes = () => [{ value: "blocked", label: "Blocked" }];
  page.generateInteractiveSeatMap.mockReturnValue(
    `<svg><g class="interactive-seat" data-full-id="${seatId}"><rect></rect></g></svg>`
  );
  updateInventory.mockRejectedValueOnce(new Error("booked"));
  await page.editSeats();
  $(modal()).find(".interactive-seat").trigger("click");
  modal().querySelector("#status-select").value = "blocked";
  click("apply-btn");
  click("save-seats-btn");
  await vi.advanceTimersByTimeAsync(0);
  expect(update).not.toHaveBeenCalled();
  expect(page.selectedShowtime.seatDetails).toBe(details);
  expect(page.selectedPerformance.seatMap.blockedSeats.s1).toEqual([]);
  expect(notify.error).toHaveBeenCalledOnce();
});

test("making a blocked indexed seat available removes that inventory entry", async () => {
  const seatId = "main-a1";
  page.selectedPerformance.venue = { layout: { sections: [{ name: "Main" }] } };
  page.selectedPerformance.seatMap = {
    indexMap: { [seatId]: {} },
    blockedSeats: { s1: ["Main-A1"] },
  };
  page.seatStatusMap = new Map([[seatId, { status: "blocked" }]]);
  page.selectedShowtime.seatDetails[seatId] = { status: "blocked" };
  page.getSeatTypes = () => [{ value: "available", label: "Available" }];
  page.generateInteractiveSeatMap.mockReturnValue(
    `<svg><g class="interactive-seat" data-full-id="${seatId}"><rect></rect></g></svg>`
  );
  await page.editSeats();
  $(modal()).find(".interactive-seat").trigger("click");
  modal().querySelector("#status-select").value = "available";
  click("apply-btn");
  click("save-seats-btn");
  await vi.advanceTimersByTimeAsync(0);
  expect(updateInventory).toHaveBeenCalledExactlyOnceWith("p1", "s1", [seatId], "available");
  expect(page.selectedPerformance.seatMap.blockedSeats.s1).toEqual([]);
  expect(page.seatStatusMap.has(seatId)).toBe(false);
});

test("the sectioned map saves its canonical seat ID and accepts pricing section zero", async () => {
  page.selectedPerformance.venue = { layout: { sections: [{ name: "Main" }] } };
  page.selectedPerformance.seatMap = { indexMap: { "main-a1": { sectionName: "Main" } } };
  page.getSeatTypes = () => [{ value: "section-0", label: "Main", sectionIndex: 0 }];
  page.generateInteractiveSeatMap.mockReturnValue(
    "<svg><g class=\"interactive-seat\" data-seat-id=\"A1\" data-full-id=\"main-a1\"></g></svg>"
  );
  await page.editSeats();
  $(modal()).find(".interactive-seat").trigger("click");
  modal().querySelector("#status-select").value = "section-0";
  click("apply-btn");
  click("save-seats-btn");
  await vi.advanceTimersByTimeAsync(0);
  expect(page.selectedShowtime.seatDetails).toEqual({
    A1: { status: "available" },
    "main-a1": { status: "assigned", sectionIndex: 0 },
  });
});

test("page cleanup disposes the editor and suppresses a late save completion", async () => {
  let finish;
  update.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await edit();
  const showtime = page.selectedShowtime;
  page.performanceLoad = Symbol();
  page.bookingLoad = Symbol();
  notify.success.mockClear();
  click("save-seats-btn");
  page.cleanup();
  finish({});
  await vi.advanceTimersByTimeAsync(0);
  expect(modal()).toBeNull();
  expect(tooltipDestroy).toHaveBeenCalledOnce();
  expect(showtime.seatDetails.A1.status).toBe("available");
  expect(page.selectedShowtime).toBeNull();
  expect(page.selectedPerformance).toBeNull();
  expect(page.performanceLoad).toBeNull();
  expect(page.bookingLoad).toBeNull();
  expect(page.updateStats).not.toHaveBeenCalled();
  expect(notify.success).not.toHaveBeenCalled();
});

async function openBatch() {
  const seatMap = {
    indexMap: {
      "level-2-aa1": { rowLabel: "AA", seatNumber: 1 },
      "level-2-a11": { rowLabel: "A", seatNumber: 11 },
      "level-2-aa3": { rowLabel: "AA", seatNumber: 3 },
      "level-2-aa4": { rowLabel: "AA", seatNumber: 4, unavailable: true },
    },
    blockedSeats: { s1: [], s2: ["level-2-aa1"] },
  };
  page.selectedPerformance.seatMap = seatMap;
  page.seatStatusMap = new Map([["level-2-aa3", { status: "reserved" }]]);
  const popup = document.createElement("div");
  document.body.append(popup);
  fire.mockImplementationOnce(config => {
    popup.innerHTML = config.html;
    config.didOpen(popup);
    return Promise.resolve({ isConfirmed: false });
  });
  getPopup.mockReturnValue(popup);
  await page.batchOperations();
  return { popup, seatMap };
}

test.each([["block-row", " aa "], ["block-column", 1]])("batch %s uses canonical seat IDs and refreshes inventory", async (button, value) => {
  const { popup, seatMap } = await openBatch();
  fire.mockResolvedValueOnce({ value });
  getById.mockResolvedValueOnce({ seatMap: { ...seatMap, blockedSeats: { ...seatMap.blockedSeats, s1: ["level-2-aa1"] } } });
  popup.querySelector(`#${button}`).click();
  await vi.advanceTimersByTimeAsync(0);
  expect(updateInventory).toHaveBeenCalledExactlyOnceWith("p1", "s1", ["level-2-aa1"], "blocked");
  expect(update).not.toHaveBeenCalled();
  expect(page.seatStatusMap.get("level-2-aa1")?.status).toBe("blocked");
  expect(page.renderSeatMap).toHaveBeenCalledOnce();
});

test("failed unblocking preserves canonical state and reports the failure once", async () => {
  const { popup, seatMap } = await openBatch();
  seatMap.blockedSeats.s1 = ["level-2-aa1"];
  updateInventory.mockRejectedValueOnce(new Error("unavailable"));
  popup.querySelector("#available-all").click();
  await vi.advanceTimersByTimeAsync(0);
  expect(updateInventory).toHaveBeenCalledExactlyOnceWith("p1", "s1", ["level-2-aa1"], "available");
  expect(seatMap.blockedSeats.s1).toEqual(["level-2-aa1"]);
  expect(getById).not.toHaveBeenCalled();
  expect(notify.error).toHaveBeenCalledOnce();
  expect(notify.success).not.toHaveBeenCalled();
});

test("a completed update followed by a failed refresh reports that distinction", async () => {
  const { popup } = await openBatch();
  fire.mockResolvedValueOnce({ isConfirmed: true });
  getById.mockRejectedValueOnce(new Error("unavailable"));
  popup.querySelector("#block-all").click();
  await vi.advanceTimersByTimeAsync(0);
  expect(updateInventory).toHaveBeenCalledExactlyOnceWith("p1", "s1", ["level-2-aa1", "level-2-a11"], "blocked");
  expect(notify.warning).toHaveBeenCalledWith("Seats were updated. Reload to see their current status.");
  expect(notify.error).not.toHaveBeenCalled();
});

test("batch refresh replaces stale claims alongside the updated seat map", async () => {
  const { popup, seatMap } = await openBatch();
  page.bookingsData = [{ id: 1, showtimeId: "s1", status: "pending", seats: ["level-2-aa3"] }];
  const bookings = [{ id: 2, showtimeId: "s1", status: "confirmed", seats: ["level-2-a11"] }];
  fetchBookings.mockResolvedValueOnce(bookings);
  getById.mockResolvedValueOnce({ seatMap: { ...seatMap, blockedSeats: { s1: ["level-2-aa1"] } } });
  fire.mockResolvedValueOnce({ value: "AA" });
  popup.querySelector("#block-row").click();
  await vi.advanceTimersByTimeAsync(0);

  expect(fetchBookings).toHaveBeenCalledExactlyOnceWith("p1", "s1");
  expect(page.bookingsData).toBe(bookings);
  expect(page.seatStatusMap.get("level-2-aa1")?.status).toBe("blocked");
  expect(page.seatStatusMap.get("level-2-a11")?.status).toBe("booked");
  expect(page.seatStatusMap.has("level-2-aa3")).toBe(false);
});

test("batch refresh marks an occupancy claim that has no booking row", async () => {
  const { popup, seatMap } = await openBatch();
  const bookings = [{ id: 2, showtimeId: "s1", status: "pending", seats: ["level-2-a11"] }];
  fetchBookings.mockResolvedValueOnce(bookings);
  getAvailability.mockResolvedValueOnce({
    availability: { occupiedSeatIds: [" LEVEL-2-A11 ", "level-2-aa3"] },
  });
  getById.mockResolvedValueOnce({ seatMap: { ...seatMap, blockedSeats: { s1: ["level-2-aa1"] } } });
  fire.mockResolvedValueOnce({ value: "AA" });
  popup.querySelector("#block-row").click();
  await vi.advanceTimersByTimeAsync(0);

  expect(getAvailability).toHaveBeenCalledExactlyOnceWith("p1", "s1");
  expect(page.seatStatusMap.get("level-2-a11")).toMatchObject({ status: "reserved", booking: { id: 2 } });
  expect(page.seatStatusMap.get("level-2-aa3")).toEqual({ status: "booked", booking: null, seatTicket: null });
  expect(page.seatStatusMap.get("level-2-aa1")?.status).toBe("blocked");
});

test("a failed booking refresh preserves the displayed snapshot", async () => {
  const { popup, seatMap } = await openBatch();
  const previousStatus = page.seatStatusMap;
  fetchBookings.mockRejectedValueOnce(new Error("unavailable"));
  getById.mockResolvedValueOnce({ seatMap: { ...seatMap, blockedSeats: { s1: ["level-2-aa1"] } } });
  fire.mockResolvedValueOnce({ value: "AA" });
  popup.querySelector("#block-row").click();
  await vi.advanceTimersByTimeAsync(0);

  expect(page.selectedPerformance.seatMap).toBe(seatMap);
  expect(page.seatStatusMap).toBe(previousStatus);
  expect(notify.warning).toHaveBeenCalledWith("Seats were updated. Reload to see their current status.");
  expect(notify.success).not.toHaveBeenCalled();
});

test("a refresh from an earlier visit cannot replace a reloaded showtime", async () => {
  page.bookingLoad = Symbol();
  const { popup, seatMap } = await openBatch();
  let finishMap;
  getById.mockImplementationOnce(() => new Promise(resolve => { finishMap = resolve; }));
  fire.mockResolvedValueOnce({ value: "AA" });
  popup.querySelector("#block-row").click();
  await vi.advanceTimersByTimeAsync(0);

  page.bookingLoad = Symbol();
  finishMap({ seatMap: { ...seatMap, blockedSeats: { s1: ["level-2-aa1"] } } });
  await vi.advanceTimersByTimeAsync(0);

  expect(page.selectedPerformance.seatMap).toBe(seatMap);
  expect(page.renderSeatMap).not.toHaveBeenCalled();
  expect(notify.success).not.toHaveBeenCalled();
});

test("a batch confirmation cannot target a newly selected showtime", async () => {
  const { popup } = await openBatch();
  let confirm;
  fire.mockImplementationOnce(() => new Promise(resolve => { confirm = resolve; }));
  popup.querySelector("#block-all").click();
  page.selectedShowtime = page.selectedPerformance.showtimes[1];
  confirm({ isConfirmed: true });
  await vi.advanceTimersByTimeAsync(0);
  expect(updateInventory).not.toHaveBeenCalled();
  expect(notify.success).not.toHaveBeenCalled();
});

function configureAdvancedSelection() {
  const seatMap = {
    indexMap: {
      "ordinary-a1": { rowLabel: "A", seatNumber: 1 },
      "opaque-blocked": { rowLabel: "A", seatNumber: 3 },
      "opaque-z": { rowLabel: "Z", seatNumber: 1 },
      "opaque-aa": { rowLabel: "AA", seatNumber: 1 },
      "opaque-ab": { rowLabel: "AB", seatNumber: 1 },
      "opaque-ac": { rowLabel: "AC", seatNumber: 1 },
    },
    blockedSeats: { s1: ["opaque-blocked"] },
  };
  page.selectedPerformance.venue = { layout: { sections: [{ name: "Main" }] } };
  page.selectedPerformance.seatMap = seatMap;
  page.seatStatusMap = new Map([["opaque-blocked", { status: "blocked" }]]);
  page.selectedShowtime.seatDetails["ordinary-a1"] = { status: "blocked" };
  getById.mockResolvedValue({ seatMap });
}

function mockSelectionDialog(interact) {
  fire.mockImplementationOnce(config => {
    const popup = document.createElement("div");
    popup.innerHTML = config.html;
    document.body.append(popup);
    config.didOpen(popup);
    interact(popup);
    const value = config.preConfirm?.();
    popup.remove();
    return Promise.resolve({ isConfirmed: true, value });
  });
}

function mockScopedBatch(buttonId) {
  fire.mockImplementationOnce(config => {
    const popup = document.createElement("div");
    popup.innerHTML = config.html;
    document.body.append(popup);
    expect(popup.querySelector("#block-row")).toBeNull();
    expect(popup.querySelector("#block-column")).toBeNull();
    config.didOpen(popup);
    getPopup.mockReturnValue(popup);
    popup.querySelector(buttonId).click();
    return Promise.resolve({ isConfirmed: false });
  });
}

test("advanced range, pattern and status selections carry canonical IDs into scoped batch actions", async () => {
  configureAdvancedSelection();
  mockSelectionDialog(popup => {
    for (const [selector, label] of [["#rowRangeStart", "Z"], ["#rowRangeEnd", "AA"]]) {
      const select = popup.querySelector(selector);
      select.value = [...select.options].find(option => option.text === label).value;
    }
    popup.querySelector("#selectRowRange").click();
    popup.querySelector("[data-pattern=alternating]").click();
    popup.querySelector("[data-status=blocked]").click();
    expect(popup.querySelector("#advSelectionCount").textContent).toBe("4");
  });
  mockScopedBatch("#block-all");
  fire.mockResolvedValueOnce({ isConfirmed: true });

  await page.advancedSelection();
  await vi.advanceTimersByTimeAsync(0);

  expect(updateInventory).toHaveBeenCalledExactlyOnceWith("p1", "s1", ["opaque-z", "opaque-aa", "opaque-ab"], "blocked");
  expect(update).not.toHaveBeenCalled();
});

test("advanced status selection removes only canonical showtime blocks", async () => {
  configureAdvancedSelection();
  mockSelectionDialog(popup => popup.querySelector("[data-status=blocked]").click());
  mockScopedBatch("#available-all");

  await page.advancedSelection();
  await vi.advanceTimersByTimeAsync(0);

  expect(updateInventory).toHaveBeenCalledExactlyOnceWith("p1", "s1", ["opaque-blocked"], "available");
});

test("advanced selection expires when the showtime changes before confirmation", async () => {
  configureAdvancedSelection();
  mockSelectionDialog(popup => {
    popup.querySelector("[data-status=available]").click();
    page.selectedShowtime = page.selectedPerformance.showtimes[1];
  });

  await page.advancedSelection();

  expect(fire).toHaveBeenCalledOnce();
  expect(updateInventory).not.toHaveBeenCalled();
});

test("the save shortcut uses the editor's save action and reports no premature success", async () => {
  const bind = vi.spyOn(keyboard, "bind").mockImplementation(() => {});
  try {
    seatDataMethods.setupKeyboardShortcuts.call(page);
    const [, saveDraft] = bind.mock.calls.find(([keys]) => keys === "ctrl+s, command+s");
    saveDraft({ preventDefault() {} });
    expect(update).not.toHaveBeenCalled();
    await edit();
    notify.success.mockClear();
    saveDraft({ preventDefault() {} });
    expect(update).toHaveBeenCalledOnce();
    expect(notify.success).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    expect(notify.success).toHaveBeenCalledOnce();
  } finally {
    bind.mockRestore();
  }
});

test("seat configuration offers availability and sections, not a reserved status", () => {
  const types = seatDataMethods.getSeatTypes.call({
    selectedPerformance: { venue: { layout: { sections: [{ name: "Main" }] } } },
    getSectionColor: () => "#fff",
  });
  expect(types.map((type) => type.value)).toEqual(["available", "blocked", "section-0"]);
});

test("a reserved editor value is not stored as seat configuration", async () => {
  await page.editSeats();
  modal().querySelector(".interactive-seat").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  const select = modal().querySelector("#status-select");
  select.insertAdjacentHTML("beforeend", "<option value=\"reserved\">Reserved</option>");
  select.value = "reserved";
  click("apply-btn");
  expect(notify.warning).toHaveBeenCalledWith("Reserved and booked seats come from bookings, not seat configuration");
  expect(page.generateInteractiveSeatMap.mock.calls.at(-1)[2].A1).toEqual({ status: "available" });
  expect(update).not.toHaveBeenCalled();
});

test("advanced selection can still choose seats reserved by a booking", async () => {
  page.selectedPerformance.seatMap = {
    indexMap: { a1: { rowLabel: "A", seatNumber: 1, unavailable: false } },
  };
  page.seatStatusMap = new Map([["a1", { status: "reserved" }]]);
  fire.mockResolvedValue({ isConfirmed: false });
  await page.advancedSelection();
  expect(fire.mock.calls[0][0].html).toContain("data-status=\"reserved\"");
});
