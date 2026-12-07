import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { update, notify, panzoom, dispose, tooltipDestroy } = vi.hoisted(() => ({
  update: vi.fn(),
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
  panzoom: vi.fn(),
  dispose: vi.fn(),
  tooltipDestroy: vi.fn(),
}));
vi.mock("@services/performanceService.js", () => ({ performanceService: { update } }));
vi.mock("@utils/ui/notification.js", () => ({ notify }));
vi.mock("@utils/panzoomSeatMap.js", () => ({ initSeatMapPanzoom: panzoom }));
vi.mock("@utils/ui/seatMapTooltip.js", () => ({
  SeatMapTooltip: class { attach() {} destroy() { tooltipDestroy(); } },
}));
import { closeModal } from "@components/Modal.js";
import { seatEditingMethods } from "../../pages/admin/seatsManagement/editing.js";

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
  panzoom.mockReturnValue({ dispose });
  document.body.innerHTML = "<div id=\"seatMapContainer\"></div>";
  const showtime = { id: "s1", seatLayout: { rows: 1, seatsPerRow: 1 }, seatDetails: { A1: { status: "available" } } };
  page = {
    ...seatEditingMethods,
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
  notify.success.mockClear();
  click("save-seats-btn");
  page.cleanup();
  finish({});
  await vi.advanceTimersByTimeAsync(0);
  expect(modal()).toBeNull();
  expect(tooltipDestroy).toHaveBeenCalledOnce();
  expect(page.selectedShowtime.seatDetails.A1.status).toBe("available");
  expect(page.updateStats).not.toHaveBeenCalled();
  expect(notify.success).not.toHaveBeenCalled();
});
