import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { fire, attach, legend, renderPreview } = vi.hoisted(() => ({
  fire: vi.fn(), attach: vi.fn(), legend: vi.fn(), renderPreview: vi.fn(),
}));
vi.mock("sweetalert2", () => ({ default: { fire } }));
vi.mock("@utils/booking/seatTooltip.js", () => ({ attachSeatTooltipListeners: attach }));
vi.mock("@components/index.js", () => ({
  SeatMap: { createLegend: legend, createSeatPlanWithStats: renderPreview },
  SeatLayoutCustomizer: {},
}));
import { storage } from "@services/index.js";
import { showtimeEditorMethods } from "../../../pages/admin/performances/showtimeEditor.js";

let options; let popup; let resolveDialog; let rejectDialog; let disposers;
const begin = (showtime = { seatDetails: {} }) => {
  document.body.insertAdjacentHTML("beforeend", "<div id=\"seatPlan_0\">original preview</div>");
  const page = {
    ...showtimeEditorMethods,
    showtimes: [{ seatLayout: { rows: 1, seatsPerRow: 2 }, ...showtime }],
    generateInteractiveSeatMap: vi.fn(() => "<svg><g class=\"interactive-seat\" data-seat-id=\"A1\"><rect /></g></svg>"),
    renderSeatPlanSVG: vi.fn(() => "saved preview"),
  };
  return { page, pending: page.editSeats(0) };
};
beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal("$", $); disposers = [];
  legend.mockReturnValue(""); attach.mockReset().mockImplementation(() => {
    const dispose = vi.fn(); disposers.push(dispose); return dispose;
  });
  fire.mockReset().mockImplementation(config => {
    options = config;
    popup = document.createElement("div"); document.body.append(popup); popup.innerHTML = config.html;
    config.didOpen(popup);
    return new Promise((resolve, reject) => { resolveDialog = resolve; rejectDialog = reject; });
  });
});
afterEach(() => {
  options?.willClose?.(popup);
  resolveDialog?.({ isConfirmed: false });
  document.body.innerHTML = ""; vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals();
});

test("initialization uses the exact rendered SVG without a delayed global lookup", async () => {
  const { pending } = begin();
  expect(attach).toHaveBeenCalledOnce();
  expect(attach.mock.calls[0][0] === popup.querySelector("svg")).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
  resolveDialog({ isConfirmed: false }); await pending;
});

test("rerender releases the previous map before attaching its replacement", async () => {
  const { pending } = begin(); vi.advanceTimersByTime(100);
  const previous = popup.querySelector("svg");
  $(popup).find("#select-all-btn").trigger("click");
  expect(disposers[0]).toHaveBeenCalledOnce();
  expect(attach).toHaveBeenCalledTimes(2);
  expect(attach.mock.calls[1][0] === popup.querySelector("svg")).toBe(true);
  expect(popup.querySelector("svg") === previous).toBe(false);
  resolveDialog({ isConfirmed: false }); await pending;
});

test("closing cancels initialization and cannot attach to replacement-page markup", async () => {
  const { pending } = begin();
  options.willClose?.(popup); popup.remove();
  document.body.innerHTML = "<div id=\"interactive-seat-map\"><svg id=\"replacement\"></svg></div>";
  vi.advanceTimersByTime(100);
  expect(attach.mock.calls.some(([target]) => target === document.getElementById("replacement") || typeof target === "string")).toBe(false);
  expect(disposers[0]).toHaveBeenCalledOnce();
  resolveDialog({ isConfirmed: false }); await pending;
});

test("settlement releases resources even when the close hook has not run", async () => {
  const { pending } = begin(); vi.advanceTimersByTime(100);
  resolveDialog({ isConfirmed: false }); await pending;
  expect(disposers[0]).toHaveBeenCalledOnce();
  options.willClose?.(popup); expect(disposers[0]).toHaveBeenCalledOnce();
});

test("a rejected dialog releases its current map and propagates the error", async () => {
  const { pending } = begin(); vi.advanceTimersByTime(100);
  const error = new Error("dialog failed"); rejectDialog(error);
  await expect(pending).rejects.toBe(error);
  expect(disposers[0]).toHaveBeenCalledOnce();
});

test("dialog actions leave foreign seat maps and counters untouched", async () => {
  document.body.innerHTML = "<div id=\"foreign\"><g class=\"interactive-seat\" data-seat-id=\"Z1\"></g><span id=\"selected-count\">foreign count</span></div>";
  const { page, pending } = begin();
  $("#foreign .interactive-seat").trigger("click");
  expect(page.generateInteractiveSeatMap).toHaveBeenCalledOnce();
  $(popup).find("#select-all-btn").trigger("click");
  expect(document.querySelector("#foreign #selected-count").textContent).toBe("foreign count");
  expect(popup.querySelector("[id=\"selected-count\"]").textContent).toBe("2");
  resolveDialog({ isConfirmed: false }); await pending;
});

test("seat clicks select and clear within the current popup", async () => {
  const { page, pending } = begin();
  $(popup).find("rect").trigger("click");
  expect(page.generateInteractiveSeatMap.mock.calls.at(-1)[3]).toEqual(["A1"]);
  $(popup).find("#clear-selection-btn").trigger("click");
  expect(page.generateInteractiveSeatMap.mock.calls.at(-1)[3]).toEqual([]);
  resolveDialog({ isConfirmed: true, value: { seatDetails: {} } }); await pending;
  expect(page.renderSeatPlanSVG).toHaveBeenCalledOnce();
});

test("events retained after close cannot rerender the closing popup", async () => {
  const { page, pending } = begin(); options.willClose?.(popup);
  $(popup).find("#select-all-btn").trigger("click");
  expect(page.generateInteractiveSeatMap).toHaveBeenCalledOnce();
  resolveDialog({ isConfirmed: false }); await pending;
});

test("applying current seat changes preserves their values and clears selection", async () => {
  const { page, pending } = begin();
  $(popup).find("rect").trigger("click");
  $(popup).find("#seat-type").val("blocked");
  $(popup).find("#seat-category").val("wheelchair");
  $(popup).find("#seat-companion").val("a2");
  $(popup).find("#seat-notes").val("Near aisle");
  $(popup).find("#apply-changes-btn").trigger("click");
  const expected = { status: "blocked", category: "wheelchair", companion: "A2", notes: "Near aisle" };
  expect(page.showtimes[0].seatDetails).toEqual({});
  expect(page.generateInteractiveSeatMap.mock.calls.at(-1)[2].A1).toEqual(expected);
  expect(page.generateInteractiveSeatMap.mock.calls.at(-1)[3]).toEqual([]);
  expect(popup.querySelector("#seat-type").value).toBe("");
  resolveDialog({ isConfirmed: true, value: options.preConfirm() }); await pending;
  expect(page.showtimes[0].seatDetails.A1).toEqual(expected);
  expect(document.getElementById("seatPlan_0").textContent).toBe("saved preview");
});

test("cancelling discards edits to an existing seat record", async () => {
  const details = { A1: { status: "available", notes: "original" } };
  const { page, pending } = begin({ seatDetails: details });
  $(popup).find("rect").trigger("click");
  $(popup).find("#seat-notes").val("draft");
  $(popup).find("#apply-changes-btn").trigger("click");
  resolveDialog({ isConfirmed: false }); await pending;
  expect(page.showtimes[0].seatDetails).toBe(details);
  expect(details.A1.notes).toBe("original");
  expect(page.renderSeatPlanSVG).not.toHaveBeenCalled();
});

test("cancelling leaves an uninitialized seat map absent", async () => {
  const { page, pending } = begin({});
  resolveDialog({ isConfirmed: false }); await pending;
  expect(page.showtimes[0]).not.toHaveProperty("seatDetails");
});

test.each(["showtime", "performance", "seat details", "preview"])("saving after replacement of %s preserves current state", async change => {
  const { page, pending } = begin();
  $(popup).find("rect").trigger("click");
  $(popup).find("#seat-notes").val("draft");
  $(popup).find("#apply-changes-btn").trigger("click");
  const value = options.preConfirm();
  if (change === "showtime") { page.showtimes[0] = { seatDetails: {} }; }
  if (change === "performance") { page.currentPerformance = { id: "new" }; }
  if (change === "seat details") { page.showtimes[0].seatDetails = {}; }
  if (change === "preview") {
    const previous = document.getElementById("seatPlan_0");
    previous.replaceWith(previous.cloneNode(true));
  }
  resolveDialog({ isConfirmed: true, value }); await pending;
  expect(page.showtimes[0].seatDetails).toEqual({});
  expect(document.getElementById("seatPlan_0").textContent).toBe("original preview");
  expect(page.renderSeatPlanSVG).not.toHaveBeenCalled();
});

test("the preview shows booked seats without writing booking fields into seat configuration", () => {
  const persisted = { A1: { status: "available", notes: "Near aisle" } };
  const getItem = vi.spyOn(storage, "getItem").mockReturnValue([
    { id: "booking-1", showtimeId: "show-1", seats: ["A1", "A2"], customerInfo: { name: "Guest" } },
  ]);
  try {
    const page = { ...showtimeEditorMethods, getSeatLayout: () => ({ rows: 1, seatsPerRow: 2 }) };
    page.renderSeatPlanSVG({ id: "show-1", seatDetails: persisted }, 0);
    expect(renderPreview.mock.calls.at(-1)[2]).toEqual({
      A1: { status: "reserved", bookingId: "booking-1", customerName: "Guest", notes: "Near aisle" },
      A2: { status: "reserved", bookingId: "booking-1", customerName: "Guest" },
    });
    expect(persisted).toEqual({ A1: { status: "available", notes: "Near aisle" } });
  } finally {
    getItem.mockRestore();
  }
});

test("detached popup actions cannot initialize another map", async () => {
  const { page, pending } = begin(); popup.remove();
  $(popup).find("#select-all-btn").trigger("click");
  expect(page.generateInteractiveSeatMap).toHaveBeenCalledOnce();
  resolveDialog({ isConfirmed: false }); await pending;
  expect(disposers[0]).toHaveBeenCalledOnce();
});

test("cleanup preserves independently registered popup handlers", async () => {
  const { pending } = begin(); const foreign = vi.fn();
  $(popup).on("click.foreign", "#select-all-btn", foreign);
  options.willClose?.(popup); $(popup).find("#select-all-btn").trigger("click");
  expect(foreign).toHaveBeenCalledOnce();
  resolveDialog({ isConfirmed: false }); await pending;
});

test("editing uses imported jQuery without an application global", async () => {
  vi.stubGlobal("$", undefined);
  const { pending } = begin();
  expect(attach).toHaveBeenCalledOnce();
  resolveDialog({ isConfirmed: false }); await pending;
});

test("reserved cannot be stored as seat configuration", async () => {
  const { page, pending } = begin();
  expect(popup.querySelector("option[value='reserved']")).toBeNull();
  $(popup).find("rect").trigger("click");
  const select = popup.querySelector("#seat-type");
  select.insertAdjacentHTML("beforeend", "<option value=\"reserved\">Reserved</option>");
  select.value = "reserved";
  $(popup).find("#apply-changes-btn").trigger("click");
  expect(page.generateInteractiveSeatMap.mock.calls.at(-1)[2].A1).toBeUndefined();
  expect(page.showtimes[0].seatDetails).toEqual({});
  resolveDialog({ isConfirmed: false });
  await pending;
});
