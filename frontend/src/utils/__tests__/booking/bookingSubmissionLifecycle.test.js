import $ from "jquery";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { fire, create, report, getUser, confirmed, navigate, notifyError } = vi.hoisted(() => ({
  fire: vi.fn(), create: vi.fn(), report: vi.fn(), getUser: vi.fn(), confirmed: vi.fn(), navigate: vi.fn(), notifyError: vi.fn(),
}));
vi.mock("sweetalert2", () => ({ default: { fire } }));
vi.mock("page", () => ({ default: navigate }));
vi.mock("@services/apiClient.js", () => ({ bookingAPI: { create }, handleApiError: report }));
vi.mock("@services/storageService.js", () => ({ storage: { getUser } }));
vi.mock("@services/notificationService.js", () => ({ notificationHelpers: { bookingConfirmed: confirmed } }));
vi.mock("@utils/ui/notification.js", () => ({ notify: { error: notifyError } }));
import BookingPage from "../../../pages/user/BookingPage.js";
import { ROUTES } from "@config/routes.js";

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const response = (extra = {}) => ({ success: true, data: { booking: { bookingReference: "B-123", status: "confirmed", paymentStatus: "paid", ...extra } } });
let owner;
beforeEach(() => {
  vi.stubGlobal("$", $);
  for (const mock of [fire, create, report, getUser, confirmed, navigate, notifyError]) {mock.mockReset();}
  fire.mockResolvedValue({}); create.mockResolvedValue(response());
  getUser.mockReturnValue({ id: "user", name: "Ada", email: "ada@example.test", phone: "12345678" });
  document.body.innerHTML = "<div id='bookingContent'></div>";
  owner = {
    ...BookingPage, performanceData: { id: "performance", title: "Original concert" }, selectedShowtimeId: "show",
    selectedSeats: ["stalls-a-1"], seatTicketTypes: { "stalls-a-1": { id: "adult", name: "Adult", price: 200, basePrice: 200 } },
  };
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  owner.cleanup(); document.body.innerHTML = ""; vi.restoreAllMocks(); vi.unstubAllGlobals();
});

test("confirmation resolving after cleanup cannot create a booking", async () => {
  const confirmation = deferred(); fire.mockReturnValueOnce(confirmation.promise);
  const pending = owner.confirmBooking(); owner.cleanup(); confirmation.resolve({ isConfirmed: true }); await pending;
  expect(create).not.toHaveBeenCalled(); expect(owner._submitting).toBe(false);
});

test.each(["performance", "showtime", "account"])("a changed %s invalidates pending confirmation", async kind => {
  const confirmation = deferred(); fire.mockReturnValueOnce(confirmation.promise);
  const pending = owner.confirmBooking();
  if (kind === "performance") {owner.performanceData = { id: "other", title: "Other concert" };}
  if (kind === "showtime") {owner.selectedShowtimeId = "other";}
  if (kind === "account") {getUser.mockReturnValue({ id: "other" });}
  confirmation.resolve({ isConfirmed: true }); await pending;
  expect(create).not.toHaveBeenCalled(); expect(owner._submitting).toBe(false);
});

test("the request retains the seats and ticket values reviewed before confirmation", async () => {
  const confirmation = deferred(); fire.mockReturnValueOnce(confirmation.promise);
  const pending = owner.confirmBooking();
  owner.seatTicketTypes["stalls-a-1"].price = 999;
  owner.seatTicketTypes["stalls-a-1"].name = "Changed";
  owner.selectedSeats.splice(0, 1, "stalls-a-2");
  owner.seatTicketTypes["stalls-a-2"] = { id: "vip", name: "VIP", price: 999 };
  confirmation.resolve({ isConfirmed: true }); await pending;
  expect(create).toHaveBeenCalledTimes(1);
  expect(create.mock.calls[0][0]).toMatchObject({
    performanceId: "performance", showtimeId: "show", seats: ["stalls-a-1"], amount: 200,
    seatTickets: [{ seatId: "stalls-a-1", ticketTypeId: "adult", ticketTypeName: "Adult", price: 200, basePrice: 200 }],
  });
  expect(confirmed).toHaveBeenCalledWith("B-123", "Original concert", "Seat stalls-a-1");
});

test("an API response after cleanup cannot show success, notify or redirect", async () => {
  const request = deferred(); fire.mockResolvedValueOnce({ isConfirmed: true }); create.mockReturnValueOnce(request.promise);
  const pending = owner.confirmBooking(); await Promise.resolve();
  expect(create).toHaveBeenCalledTimes(1); owner.cleanup(); request.resolve(response()); await pending;
  expect(fire).toHaveBeenCalledTimes(1); expect(confirmed).not.toHaveBeenCalled(); expect(navigate).not.toHaveBeenCalled();
  expect(owner._submitting).toBe(false);
});

test("an API failure after cleanup cannot show a failure dialog on the next page", async () => {
  const request = deferred(); fire.mockResolvedValueOnce({ isConfirmed: true }); create.mockReturnValueOnce(request.promise);
  const pending = owner.confirmBooking(); await Promise.resolve(); owner.cleanup(); request.reject(new Error("old failure")); await pending;
  expect(fire).toHaveBeenCalledTimes(1); expect(report).not.toHaveBeenCalled(); expect(owner._submitting).toBe(false);
});

test("closing an obsolete success dialog cannot redirect the next page", async () => {
  const success = deferred(); fire.mockResolvedValueOnce({ isConfirmed: true }).mockReturnValueOnce(success.promise);
  const pending = owner.confirmBooking(); await vi.waitFor(() => expect(fire).toHaveBeenCalledTimes(2));
  owner.cleanup(); success.resolve({}); await pending; await Promise.resolve();
  expect(navigate).not.toHaveBeenCalled(); expect(owner._submitting).toBe(false);
});

test("a rejected confirmation releases the submission guard", async () => {
  fire.mockRejectedValueOnce(new Error("dialog failed"));
  await expect(owner.confirmBooking()).rejects.toThrow("dialog failed");
  expect(owner._submitting).toBe(false); expect(create).not.toHaveBeenCalled();
});

test("a preparation error releases the submission guard", async () => {
  owner.calculateTotalPrice = () => { throw new Error("preparation failed"); };
  await expect(owner.confirmBooking()).rejects.toThrow("preparation failed");
  expect(owner._submitting).toBe(false); expect(create).not.toHaveBeenCalled();
});

test("repeated submission during confirmation still sends only one request", async () => {
  const confirmation = deferred(); fire.mockReturnValueOnce(confirmation.promise);
  const pending = owner.confirmBooking(); await owner.confirmBooking();
  expect(fire).toHaveBeenCalledTimes(1); confirmation.resolve({ isConfirmed: true }); await pending;
  expect(create).toHaveBeenCalledTimes(1); expect(owner._submitting).toBe(false);
});

test("current confirmed bookings still notify and navigate after acknowledgment", async () => {
  fire.mockResolvedValueOnce({ isConfirmed: true }); await owner.confirmBooking();
  expect(fire.mock.calls[1][0].title).toBe("Booking Confirmed");
  expect(confirmed).toHaveBeenCalledWith("B-123", "Original concert", "Seat stalls-a-1");
  expect(navigate).toHaveBeenCalledExactlyOnceWith(ROUTES.USER.BOOKINGS);
  expect(owner._submitting).toBe(false);
});

test("pending server outcomes keep pending copy and skip confirmed notifications", async () => {
  fire.mockResolvedValueOnce({ isConfirmed: true }); create.mockResolvedValueOnce(response({ status: "pending", paymentStatus: "pending" }));
  await owner.confirmBooking();
  expect(fire.mock.calls[1][0].title).toBe("Booking Received"); expect(confirmed).not.toHaveBeenCalled();
  expect(navigate).toHaveBeenCalledExactlyOnceWith(ROUTES.USER.BOOKINGS);
});

test("a current API failure retains the failure UI and releases submission", async () => {
  const error = new Error("current failure"); fire.mockResolvedValueOnce({ isConfirmed: true }); create.mockRejectedValueOnce(error);
  await owner.confirmBooking();
  expect(report).toHaveBeenCalledExactlyOnceWith(error); expect(fire.mock.calls[1][0].title).toBe("Booking Failed");
  expect(navigate).not.toHaveBeenCalled(); expect(owner._submitting).toBe(false);
});

test("cancelling confirmation sends no request and releases submission", async () => {
  fire.mockResolvedValueOnce({ isConfirmed: false }); await owner.confirmBooking();
  expect(create).not.toHaveBeenCalled(); expect(owner._submitting).toBe(false);
});

test("guest validation still prevents an incomplete request", async () => {
  getUser.mockReturnValue(null); await owner.confirmBooking();
  expect(notifyError).toHaveBeenCalledWith("Please fill in all contact information");
  expect(create).not.toHaveBeenCalled(); expect(owner._submitting).toBe(false);
});

test("server booking references remain literal in the success dialog", async () => {
  const reference = "<img data-injected src=x> & 'B-123'";
  fire.mockResolvedValueOnce({ isConfirmed: true }); create.mockResolvedValueOnce(response({ bookingReference: reference }));
  await owner.confirmBooking();
  const container = document.createElement("div"); container.innerHTML = fire.mock.calls[1][0].html;
  expect(container.querySelector("[data-injected],img,script")).toBeNull();
  expect(container.textContent).toContain(reference);
});

test("submission remains guarded until the current success dialog is acknowledged", async () => {
  const success = deferred(); fire.mockResolvedValueOnce({ isConfirmed: true }).mockReturnValueOnce(success.promise);
  const pending = owner.confirmBooking(); await vi.waitFor(() => expect(fire).toHaveBeenCalledTimes(2));
  expect(owner._submitting).toBe(true); await owner.confirmBooking();
  expect(fire).toHaveBeenCalledTimes(2); expect(create).toHaveBeenCalledTimes(1);
  success.resolve({}); await pending; expect(owner._submitting).toBe(false);
});

test("a success-dialog failure cannot misreport an already-created booking as an API failure", async () => {
  fire.mockResolvedValueOnce({ isConfirmed: true }).mockRejectedValueOnce(new Error("success dialog failed"));
  await expect(owner.confirmBooking()).rejects.toThrow("success dialog failed");
  expect(create).toHaveBeenCalledTimes(1); expect(report).not.toHaveBeenCalled();
  expect(fire).toHaveBeenCalledTimes(2); expect(owner._submitting).toBe(false);
});

test.each(["performance", "account"])("a changed %s suppresses completion of an in-flight request", async kind => {
  const request = deferred(); fire.mockResolvedValueOnce({ isConfirmed: true }); create.mockReturnValueOnce(request.promise);
  const pending = owner.confirmBooking(); await Promise.resolve();
  if (kind === "performance") {owner.performanceData = { id: "other", title: "Other concert" };}
  if (kind === "account") {getUser.mockReturnValue({ id: "other" });}
  request.resolve(response()); await pending;
  expect(fire).toHaveBeenCalledTimes(1); expect(confirmed).not.toHaveBeenCalled(); expect(navigate).not.toHaveBeenCalled();
  expect(owner._submitting).toBe(false);
});

test("guest contact data comes from the current booking form", async () => {
  getUser.mockReturnValue(null); fire.mockResolvedValueOnce({ isConfirmed: true });
  document.body.insertAdjacentHTML("afterbegin", "<input id='guestName' value='Other form'>");
  document.getElementById("bookingContent").innerHTML = "<input id='guestName' value=' Ada '><input id='guestEmail' value=' ada@example.test '><input id='guestPhone' value=' 12345678 '>";
  await owner.confirmBooking();
  expect(create.mock.calls[0][0].customerInfo).toEqual({ name: "Ada", email: "ada@example.test", phone: "12345678", isGuest: true });
  expect(confirmed).not.toHaveBeenCalled(); expect(navigate).toHaveBeenCalledExactlyOnceWith(ROUTES.HOME);
});
