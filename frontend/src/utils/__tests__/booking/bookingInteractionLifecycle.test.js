import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { initialize, attachTooltip } = vi.hoisted(() => ({ initialize: vi.fn(), attachTooltip: vi.fn() }));
vi.mock("@utils/panzoomSeatMap.js", () => ({ initSeatMapPanzoom: initialize }));
vi.mock("@utils/booking/seatTooltip.js", () => ({ attachSeatTooltipListeners: attachTooltip }));
import { bookingInteractionMethods } from "../../../pages/user/booking/interaction.js";
import BookingPage from "../../../pages/user/BookingPage.js";

let pages;
let instances;
let detachTooltip;
const fixture = () => {
  document.body.innerHTML = "<div id=\"bookingContent\"><div id=\"seatMap\"><svg><g class=\"interactive-seat\" data-full-id=\"stalls-a-1\"></g></svg></div><button class=\"zoom-btn\" data-zoom=\"in\"></button><button class=\"assign-ticket-btn\" data-seat=\"stalls-a-1\" data-ticket='{\"id\":\"adult\",\"price\":100}'></button></div>";
  return document.getElementById("bookingContent");
};
const page = () => {
  const value = { ...bookingInteractionMethods, seatTicketTypes: {}, renderBookingForm: vi.fn().mockResolvedValue(undefined), updateProgressSteps: vi.fn() };
  pages.push(value);
  return value;
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("$", $);
  pages = []; instances = []; detachTooltip = vi.fn();
  initialize.mockReset().mockImplementation(() => {
    const instance = { dispose: vi.fn(), smoothZoom: vi.fn(), _clamp: vi.fn() };
    instances.push(instance);
    return instance;
  });
  attachTooltip.mockReset().mockReturnValue(detachTooltip);
  fixture();
});
afterEach(() => {
  for (const owner of pages) { owner.cleanup?.(); }
  $(document).off("click", ".assign-ticket-btn").off("click", ".zoom-btn");
  document.body.innerHTML = "";
  vi.clearAllTimers(); vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("repeated attachment initializes only the latest captured map", () => {
  const owner = page();
  owner.attachEventListeners(); owner.attachEventListeners();
  vi.advanceTimersByTime(100);
  expect(initialize).toHaveBeenCalledTimes(1);
  expect(initialize.mock.calls[0][0] === document.getElementById("seatMap")).toBe(true);
  expect(attachTooltip.mock.calls[0][0] === document.querySelector("#seatMap svg")).toBe(true);
});

test("a replaced map is never initialized by an older callback", () => {
  const owner = page(); owner.attachEventListeners();
  fixture();
  vi.advanceTimersByTime(100);
  expect(initialize).not.toHaveBeenCalled();
  expect(attachTooltip).not.toHaveBeenCalled();
});

test("cleanup cancels pending setup through the composed page hook", () => {
  expect(typeof BookingPage.cleanup).toBe("function");
  const owner = page(); owner.attachEventListeners();
  BookingPage.cleanup.call(owner);
  vi.advanceTimersByTime(100);
  expect(initialize).not.toHaveBeenCalled();
});

test("replacement and repeated cleanup dispose each initialized instance once", () => {
  const owner = page(); owner.attachEventListeners(); vi.advanceTimersByTime(100);
  owner.attachEventListeners();
  expect(instances[0].dispose).toHaveBeenCalledTimes(1);
  expect(detachTooltip).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(100);
  owner.cleanup(); owner.cleanup();
  expect(instances[1].dispose).toHaveBeenCalledTimes(1);
  expect(detachTooltip).toHaveBeenCalledTimes(2);
  expect(owner._pz).toBeNull();
});

test("cleanup removes owned actions and preserves unrelated delegated handlers", () => {
  const root = document.getElementById("bookingContent");
  const outside = vi.fn(); $(root).on("click.otherFeature", ".assign-ticket-btn", outside);
  const owner = page(); owner.attachEventListeners(); owner.cleanup();
  $(root).find(".assign-ticket-btn").trigger("click");
  expect(owner.seatTicketTypes).toEqual({});
  expect(owner.renderBookingForm).not.toHaveBeenCalled();
  expect(outside).toHaveBeenCalledTimes(1);
  $(root).off(".otherFeature");
});

test("assignment stays functional inside the captured form and ignores another form", async () => {
  const root = document.getElementById("bookingContent");
  const owner = page(); owner.attachEventListeners(); owner.attachEventListeners();
  $("body").append("<button class=\"assign-ticket-btn\" data-seat=\"foreign\" data-ticket='{\"price\":999}'></button>");
  $("body > .assign-ticket-btn").trigger("click");
  expect(owner.seatTicketTypes).toEqual({});
  $(root).find(".assign-ticket-btn").trigger("click");
  await Promise.resolve();
  expect(owner.seatTicketTypes).toEqual({ "stalls-a-1": { id: "adult", price: 100 } });
  expect(owner.renderBookingForm).toHaveBeenCalledTimes(1);
  expect(owner.updateProgressSteps).toHaveBeenCalledTimes(1);
});

test("cleanup cancels delayed clamp work instead of applying it to a replacement instance", () => {
  const owner = page(); owner.attachEventListeners(); vi.advanceTimersByTime(100);
  $(".zoom-btn").trigger("click");
  expect(instances[0].smoothZoom).toHaveBeenCalledTimes(1);
  owner.cleanup(); owner.attachEventListeners(); vi.advanceTimersByTime(260);
  expect(instances[0]._clamp).not.toHaveBeenCalled();
  expect(instances[1]._clamp).not.toHaveBeenCalled();
});

test("missing booking content cannot initialize a foreign seat map", () => {
  document.body.innerHTML = "<div id='seatMap'><svg></svg></div>";
  page().attachEventListeners(); vi.advanceTimersByTime(100);
  expect(initialize).not.toHaveBeenCalled();
});

test("current zoom actions retain their delayed clamp and accessible seats", () => {
  const owner = page(); owner.attachEventListeners(); vi.advanceTimersByTime(100);
  expect(document.querySelector(".interactive-seat").getAttribute("tabindex")).toBe("0");
  $(".zoom-btn").trigger("click"); vi.advanceTimersByTime(160);
  expect(instances[0].smoothZoom).toHaveBeenCalledWith(0, 0, 1.15);
  expect(instances[0]._clamp).toHaveBeenCalledTimes(1);
});

test("current seat keyboard and guest validation handlers remain functional", () => {
  const owner = page(); owner.toggleSeat = vi.fn(); owner.attachEventListeners();
  $(".interactive-seat").trigger($.Event("keydown", { key: "Enter" }));
  expect(owner.toggleSeat).toHaveBeenCalledWith("stalls-a-1");
  $("#bookingContent").append("<input id='guestName' value='A'>");
  $("#guestName").trigger("blur");
  expect($("#guestName").hasClass("border-red-500")).toBe(true);
  $("#guestName").val("Ada").trigger("blur");
  expect($("#guestName").hasClass("border-green-500")).toBe(true);
  expect($("#bookingContent .error-message").length).toBe(0);
});
