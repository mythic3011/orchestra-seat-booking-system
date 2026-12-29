import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Toast } from "@components/Toast.js";
import { notify } from "../../ui/notification.js";
beforeEach(() => { vi.useFakeTimers(); document.body.innerHTML = ""; });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); document.body.innerHTML = ""; });
test("manual dismissal cancels appearance and automatic-dismiss timers", () => {
  const toast = Toast.success("Saved", null, 10000); Toast.dismiss(toast);
  expect(vi.getTimerCount()).toBe(1); vi.advanceTimersByTime(10);
  expect(toast.classList.contains("opacity-100")).toBe(false);
  vi.advanceTimersByTime(290); expect(toast.isConnected).toBe(false); expect(vi.getTimerCount()).toBe(0);
});
test("repeated dismissal owns only one removal delay", () => {
  const toast = Toast.info("Message", null, 0); vi.advanceTimersByTime(10);
  Toast.dismiss(toast); Toast.dismiss(toast); Toast.dismiss(toast);
  expect(vi.getTimerCount()).toBe(1); vi.advanceTimersByTime(300); expect(toast.isConnected).toBe(false);
});
test("close button dismisses without inline event-script execution", () => {
  const toast = Toast.info("Message", null, 0); toast.querySelector("button").click(); vi.advanceTimersByTime(300);
  expect(toast.isConnected).toBe(false); expect(toast.querySelector("button").hasAttribute("onclick")).toBe(false);
});
test("dismiss-all cancels each toast's own work and remains idempotent", () => {
  const first = Toast.info("First"); const second = notify.success("Second");
  Toast.dismissAll(); Toast.dismissAll(); expect(vi.getTimerCount()).toBe(2); vi.advanceTimersByTime(300);
  expect(first.isConnected).toBe(false); expect(second.isConnected).toBe(false); expect(vi.getTimerCount()).toBe(0);
});
test("extended notification dismissal shares timer ownership", () => {
  const toast = notify.saved("Saved", 10000); notify.dismiss(toast); vi.advanceTimersByTime(300);
  expect(toast.isConnected).toBe(false); expect(vi.getTimerCount()).toBe(0);
});
test("ordinary automatic dismissal retains appearance and removal delays", () => {
  const toast = Toast.info("Message", null, 100); vi.advanceTimersByTime(10); expect(toast.classList.contains("opacity-100")).toBe(true);
  vi.advanceTimersByTime(90); expect(toast.isConnected).toBe(true); expect(toast.classList.contains("opacity-0")).toBe(true);
  vi.advanceTimersByTime(300); expect(toast.isConnected).toBe(false);
});
test("persistent notifications remain until explicitly dismissed", () => {
  const toast = notify.loading("Working"); vi.advanceTimersByTime(10000); expect(toast.isConnected).toBe(true);
  notify.dismiss(toast); vi.advanceTimersByTime(300); expect(toast.isConnected).toBe(false);
});
test("message and title already preserve markup as literal text", () => {
  const payload = "<img data-probe=\"x\" src=x> & \"quoted\""; const toast = Toast.success(payload, payload, 0);
  expect(toast.querySelector("[data-probe]")).toBeNull(); expect(toast.textContent).toContain(payload);
});
test("dismissal tolerates missing or detached elements", () => {
  expect(() => Toast.dismiss(null)).not.toThrow(); const toast = Toast.create({ message: "Detached", type: "info" }); Toast.dismiss(toast);
  expect(vi.getTimerCount()).toBe(0);
});

test("dismissing one toast does not cancel another toast's automatic lifetime", () => {
  const first = Toast.info("First", null, 1000); const second = notify.success("Second", 1000);
  Toast.dismiss(first); vi.advanceTimersByTime(300); expect(first.isConnected).toBe(false); expect(second.isConnected).toBe(true);
  vi.advanceTimersByTime(1000); expect(second.isConnected).toBe(false); expect(vi.getTimerCount()).toBe(0);
});
test("close button retains the public dismiss event", () => {
  const toast = Toast.info("Message", null, 0); const dismissed = vi.fn(); toast.addEventListener("dismiss", dismissed);
  toast.querySelector("button").click(); expect(dismissed).toHaveBeenCalledTimes(1); vi.advanceTimersByTime(300); expect(toast.isConnected).toBe(false);
});
test("explicit dismissal releases timers even if a caller already detached the toast", () => {
  const toast = Toast.info("Detached", null, 10000); toast.remove(); Toast.dismiss(toast);
  expect(vi.getTimerCount()).toBe(0);
});
