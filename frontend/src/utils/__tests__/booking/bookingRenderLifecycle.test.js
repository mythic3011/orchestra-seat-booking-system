import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { getById, getAll, drawMap } = vi.hoisted(() => ({ getById: vi.fn(), getAll: vi.fn(), drawMap: vi.fn() }));
vi.mock("@services/performanceService.js", () => ({ performanceService: { getById, getAll } }));
vi.mock("@components/booking/SeatMap.js", () => ({ SeatMap: { generateFromLayout: drawMap } }));
import BookingPage from "../../../pages/user/BookingPage.js";

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const performance = id => ({ id, venue: { layout: { sections: [] } } });
const fixture = () => { document.body.innerHTML = "<div id='bookingContent'>unchanged</div>"; };
let owners;
let logError;
const owner = () => {
  const value = {
    ...BookingPage, performanceData: performance("initial"), selectedSeats: [], seatTicketTypes: {}, bookingStep: 1,
    getBookedSeats: vi.fn().mockResolvedValue([]), getPricingSections: () => [], getBlockedSeatsForShowtime: () => [],
    renderStepContent: vi.fn().mockResolvedValue("<p>current step</p>"), renderBookingSummary: () => "summary",
    attachEventListeners: vi.fn(), showError: vi.fn(),
  };
  owners.push(value);
  return value;
};
beforeEach(() => {
  owners = []; fixture(); vi.stubGlobal("$", $);
  getById.mockReset(); getAll.mockReset();
  drawMap.mockReset().mockImplementation((layout, seats) => `<pre>${JSON.stringify(seats)}</pre>`);
  logError = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  for (const value of owners) { value.cleanup(); }
  $(document).off("click", "#retryAvailability");
  document.body.innerHTML = ""; vi.restoreAllMocks(); vi.unstubAllGlobals();
});

test("a slower availability response cannot replace the latest form", async () => {
  const value = owner(), old = deferred();
  value.getBookedSeats.mockReturnValueOnce(old.promise).mockResolvedValueOnce(["new-seat"]);
  const first = value.renderBookingForm();
  await value.renderBookingForm();
  old.resolve(["old-seat"]); await first;
  expect(document.body.textContent).toContain("new-seat");
  expect(document.body.textContent).not.toContain("old-seat");
  expect(value.attachEventListeners).toHaveBeenCalledTimes(1);
});

test("an older availability error cannot replace a newer successful form", async () => {
  const value = owner(), old = deferred();
  value.getBookedSeats.mockReturnValueOnce(old.promise).mockResolvedValueOnce(["new-seat"]);
  const first = value.renderBookingForm(); await value.renderBookingForm();
  old.reject(new Error("old failure")); await first;
  expect(document.body.textContent).toContain("new-seat");
  expect(document.getElementById("retryAvailability")).toBeNull();
  expect(logError).not.toHaveBeenCalled();
});

test("cleanup invalidates pending availability without writing or attaching handlers", async () => {
  const value = owner(), request = deferred(); value.getBookedSeats.mockReturnValueOnce(request.promise);
  const pending = value.renderBookingForm(); value.cleanup();
  request.resolve([]); await pending;
  expect(document.body.textContent).toBe("unchanged");
  expect(value.attachEventListeners).not.toHaveBeenCalled();
});

test("replacing the booking container prevents old work from writing into the new container", async () => {
  const value = owner(), request = deferred(); value.getBookedSeats.mockReturnValueOnce(request.promise);
  const pending = value.renderBookingForm(); fixture(); request.resolve([]); await pending;
  expect(document.body.textContent).toBe("unchanged");
  expect(value.attachEventListeners).not.toHaveBeenCalled();
});

test("a slower step renderer cannot overwrite a newer form", async () => {
  const value = owner(), old = deferred(); value.renderStepContent.mockReturnValueOnce(old.promise).mockResolvedValueOnce("new step");
  const first = value.renderBookingForm(); await Promise.resolve();
  await value.renderBookingForm(); old.resolve("old step"); await first;
  expect(document.body.textContent).toContain("new step");
  expect(document.body.textContent).not.toContain("old step");
  expect(value.attachEventListeners).toHaveBeenCalledTimes(1);
});

test.each(["performance", "showtime", "step"])("changed %s context invalidates pending form output", async kind => {
  const value = owner(), request = deferred(); value.getBookedSeats.mockReturnValueOnce(request.promise);
  const pending = value.renderBookingForm();
  if (kind === "performance") {value.performanceData = performance("other");}
  if (kind === "showtime") {value.selectedShowtimeId = "other";}
  if (kind === "step") {value.bookingStep = 2;}
  request.resolve([]); await pending;
  expect(document.body.textContent).toBe("unchanged");
  expect(value.attachEventListeners).not.toHaveBeenCalled();
});

test("the latest page load owns performance state when responses finish out of order", async () => {
  const value = owner(), old = deferred(); value.renderBookingForm = vi.fn().mockResolvedValue(undefined);
  getById.mockReturnValueOnce(old.promise).mockResolvedValueOnce(performance("new"));
  const first = value.afterRender({ performance: "old" }); await value.afterRender({ performance: "new" });
  old.resolve(performance("old")); await first;
  expect(value.performanceData.id).toBe("new");
  expect(value.renderBookingForm).toHaveBeenCalledTimes(1);
});

test("cleanup prevents a pending showtime lookup from restoring page state", async () => {
  const value = owner(), request = deferred(); value.renderBookingForm = vi.fn(); getAll.mockReturnValueOnce(request.promise);
  const pending = value.afterRender({ showtime: "show" }); value.cleanup();
  request.resolve([{ ...performance("old"), showtimes: [{ id: "show" }] }]); await pending;
  expect(value.performanceData).toBeNull();
  expect(value.selectedShowtimeId).toBeNull();
  expect(value.renderBookingForm).not.toHaveBeenCalled();
});

test("a stale performance-load failure cannot display an error on the new page", async () => {
  const value = owner(), old = deferred(); value.renderBookingForm = vi.fn();
  getById.mockReturnValueOnce(old.promise).mockResolvedValueOnce(performance("new"));
  const first = value.afterRender({ performance: "old" }); await value.afterRender({ performance: "new" });
  old.reject(new Error("old failure")); await first;
  expect(value.showError).not.toHaveBeenCalled(); expect(logError).not.toHaveBeenCalled();
});

test("a current availability failure retains a functional retry", async () => {
  const value = owner(); value.getBookedSeats.mockRejectedValueOnce(new Error("current failure")).mockResolvedValueOnce(["retry-seat"]);
  await value.renderBookingForm();
  expect(document.body.textContent).toContain("Seat availability unavailable");
  document.getElementById("retryAvailability").click();
  await vi.waitFor(() => expect(value.attachEventListeners).toHaveBeenCalledTimes(1));
  expect(document.body.textContent).toContain("retry-seat");
});

test("an old retry control cannot restart a form after cleanup", async () => {
  const value = owner(); value.getBookedSeats.mockRejectedValueOnce(new Error("current failure"));
  await value.renderBookingForm(); value.cleanup();
  document.getElementById("retryAvailability").click(); await Promise.resolve();
  expect(value.getBookedSeats).toHaveBeenCalledTimes(1);
});

test("cleanup during step rendering prevents both form output and resource attachment", async () => {
  const value = owner(), step = deferred(); value.renderStepContent.mockReturnValueOnce(step.promise);
  const pending = value.renderBookingForm(); await Promise.resolve(); value.cleanup();
  step.resolve("late step"); await pending;
  expect(document.body.textContent).toBe("unchanged");
  expect(value.attachEventListeners).not.toHaveBeenCalled();
});

test("a current showtime lookup still sets the performance and renders its form", async () => {
  const value = owner(); value.renderBookingForm = vi.fn();
  const result = { ...performance("current"), showtimes: [{ id: "show" }] };
  getAll.mockResolvedValue([performance("other"), result]);
  await value.afterRender({ showtime: "show" });
  expect(value.performanceData).toBe(result);
  expect(value.selectedShowtimeId).toBe("show");
  expect(value.renderBookingForm).toHaveBeenCalledTimes(1);
  expect(value.showError).not.toHaveBeenCalled();
});

test("a current performance-load error still displays the error state", async () => {
  const value = owner(); getById.mockRejectedValue(new Error("current failure"));
  await value.afterRender({ performance: "current" });
  expect(value.showError).toHaveBeenCalledWith("Failed to load performance data. Please check your connection and try again.", 5);
  expect(logError).toHaveBeenCalledTimes(1);
});

test("an action completing after cleanup cannot update the next page's progress", async () => {
  const value = owner(), form = deferred();
  value.renderBookingForm = vi.fn().mockReturnValue(form.promise); value.updateProgressSteps = vi.fn();
  $("#bookingContent").html("<button class='assign-ticket-btn' data-seat='stalls-a-1' data-ticket='{}'></button>");
  BookingPage.attachEventListeners.call(value);
  $(".assign-ticket-btn").trigger("click"); value.cleanup();
  form.resolve(); await Promise.resolve();
  expect(value.updateProgressSteps).not.toHaveBeenCalled();
});

test("occupied seat ids are normalized and a block does not replace an occupied seat", async () => {
  const value = owner();
  value.getBookedSeats.mockResolvedValueOnce([" HALL-A1 ", "hall-a1"]);
  value.getBlockedSeatsForShowtime = () => ["Hall-A1", "Hall-A2"];
  await value.renderBookingForm();
  const seats = JSON.parse(document.querySelector("#seatMap pre").textContent);
  expect(seats["hall-a1"]).toEqual({ status: "booked" });
  expect(seats["hall-a2"]).toEqual({ status: "blocked" });
  expect(seats[" HALL-A1 "]).toBeUndefined();
  expect(Object.values(seats).some((seat) => seat.status === "reserved")).toBe(false);
});

test("permanent blocks and the selected showtime are blocked, and another showtime is not", async () => {
  const value = {
    ...BookingPage,
    performanceData: {
      id: "initial",
      venue: { layout: { sections: [] } },
      seatMap: {
        indexMap: { "hall-a3": { unavailable: true }, "hall-a4": { unavailable: false } },
        blockedSeats: { "": ["Hall-A5"], matinee: ["Hall-A2"], evening: ["hall-a9"] },
      },
    },
    selectedSeats: [], seatTicketTypes: {}, bookingStep: 1, selectedShowtimeId: "matinee",
    getBookedSeats: vi.fn().mockResolvedValue([" HALL-A1 "]),
    getPricingSections: () => [],
    renderStepContent: vi.fn().mockResolvedValue("<p>current step</p>"),
    renderBookingSummary: () => "summary",
    attachEventListeners: vi.fn(), showError: vi.fn(),
  };
  owners.push(value);
  await value.renderBookingForm();
  const seats = JSON.parse(document.querySelector("#seatMap pre").textContent);
  expect(seats["hall-a1"]).toEqual({ status: "booked" });
  expect(seats["hall-a2"]).toEqual({ status: "blocked" });
  expect(seats["hall-a3"]).toEqual({ status: "blocked" });
  expect(seats["hall-a5"]).toEqual({ status: "blocked" });
  expect(seats["hall-a4"]).toBeUndefined();
  expect(seats["hall-a9"]).toBeUndefined();
});
