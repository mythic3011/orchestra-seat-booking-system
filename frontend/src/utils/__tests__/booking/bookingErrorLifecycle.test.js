import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { navigate, notifyError } = vi.hoisted(() => ({ navigate: vi.fn(), notifyError: vi.fn() }));
vi.mock("page", () => ({ default: navigate }));
vi.mock("@utils/ui/notification.js", () => ({ notify: { error: notifyError } }));
import BookingPage from "../../../pages/user/BookingPage.js";
import { ROUTES } from "@config/routes.js";

let owner;
beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal("$", $); navigate.mockReset(); notifyError.mockReset();
  document.body.innerHTML = "<div id='bookingContent'></div>";
  owner = { ...BookingPage, performanceData: { venue: { layout: { sections: [] } } } };
});
afterEach(() => {
  owner.cleanup(); document.body.innerHTML = "";
  vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals();
});

test("cleanup immediately cancels an error countdown and redirect", () => {
  owner.showError("old page"); owner.cleanup();
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(10000);
  expect(navigate).not.toHaveBeenCalled();
});

test("resetting for another booking immediately cancels the previous error", () => {
  owner.showError("old page"); owner.resetState();
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(10000);
  expect(navigate).not.toHaveBeenCalled();
});

test("a new error owns the only countdown and redirects once at its own deadline", () => {
  owner.showError("first", 2); vi.advanceTimersByTime(1000);
  owner.showError("second", 5); vi.advanceTimersByTime(2000);
  expect(navigate).not.toHaveBeenCalled();
  expect(document.getElementById("countdown").textContent).toBe("3");
  vi.advanceTimersByTime(3000);
  expect(navigate).toHaveBeenCalledExactlyOnceWith(ROUTES.PUBLIC.PERFORMANCES);
  expect(vi.getTimerCount()).toBe(0);
});

test("a current countdown displays elapsed seconds and redirects at the advertised deadline", () => {
  owner.showError("current");
  expect(document.getElementById("countdown").textContent).toBe("5");
  vi.advanceTimersByTime(1000);
  expect(document.getElementById("countdown").textContent).toBe("4");
  expect(document.getElementById("progressBar").style.width).toBe("80%");
  vi.advanceTimersByTime(4000);
  expect(navigate).toHaveBeenCalledExactlyOnceWith(ROUTES.PUBLIC.PERFORMANCES);
  expect(vi.getTimerCount()).toBe(0);
  expect(notifyError).toHaveBeenCalledExactlyOnceWith("current");
});

test("replacement content in the same container cannot receive stale countdown writes", () => {
  owner.showError("old page");
  document.getElementById("bookingContent").innerHTML = "<span id='countdown'>new</span><div id='progressBar' style='width: 55%'></div>";
  vi.advanceTimersByTime(10000);
  expect(document.getElementById("countdown").textContent).toBe("new");
  expect(document.getElementById("progressBar").style.width).toBe("55%");
  expect(navigate).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

test("a replacement container cannot inherit an old error redirect", () => {
  owner.showError("old page");
  document.body.innerHTML = "<div id='bookingContent'>new page</div>";
  vi.advanceTimersByTime(10000);
  expect(navigate).not.toHaveBeenCalled();
  expect(document.body.textContent).toBe("new page");
});

test("starting a form render cancels the error while availability is pending", async () => {
  owner.showError("old page");
  let resolve;
  owner.getBookedSeats = () => new Promise(yes => { resolve = yes; });
  const pending = owner.renderBookingForm();
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(10000); expect(navigate).not.toHaveBeenCalled();
  owner.cleanup(); resolve([]); await pending;
});

test("zero delay redirects immediately without leaving timers", () => {
  owner.showError("current", 0);
  expect(navigate).toHaveBeenCalledExactlyOnceWith(ROUTES.PUBLIC.PERFORMANCES);
  expect(vi.getTimerCount()).toBe(0);
});

test("error text remains literal and cannot inject markup", () => {
  const message = "<img data-injected src=x> & 'Unavailable'";
  owner.showError(message);
  expect(document.querySelector("[data-injected],img,script")).toBeNull();
  expect(document.body.textContent).toContain(message);
  expect(notifyError).toHaveBeenCalledWith(message);
});

test("fractional delays retain their exact deadline", () => {
  owner.showError("current", 0.5);
  vi.advanceTimersByTime(499); expect(navigate).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(navigate).toHaveBeenCalledExactlyOnceWith(ROUTES.PUBLIC.PERFORMANCES);
  expect(vi.getTimerCount()).toBe(0);
});

test.each([-1, NaN, Infinity, Number.MAX_VALUE, "5"])("invalid delay %s fails before scheduling work", delay => {
  expect(() => owner.showError("invalid", delay)).toThrow(RangeError);
  expect(vi.getTimerCount()).toBe(0);
  expect(notifyError).not.toHaveBeenCalled();
});

test("cleanup preserves timers owned by other features", () => {
  const other = vi.fn(); setTimeout(other, 1000);
  owner.showError("old page"); owner.cleanup();
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(1000);
  expect(other).toHaveBeenCalledTimes(1);
  expect(navigate).not.toHaveBeenCalled();
});
