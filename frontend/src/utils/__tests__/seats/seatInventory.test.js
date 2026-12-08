import { expect, it } from "vitest";
import { buildSeatStatusMap, calculateBookingStatistics, claimUnlistedOccupiedSeats, collectBlockedSeatIds, getSeatStatus, unavailableSeatDetails } from "../../seatStatusCalculator.js";

const seatMap = {
  total: 6,
  indexMap: { "hall-a1": {}, "hall-a2": {}, "hall-a3": { unavailable: true }, "hall-a4": {}, "hall-a5": {}, "hall-a6": {} },
  blockedSeats: { "": ["hall-a4"], a: ["hall-a2", "hall-a4", "hall-a5"], b: ["hall-a6"] },
};
const bookings = [
  { id: 1, status: "confirmed", showtimeId: null, seats: [" HALL-A1 "] },
  { id: 2, status: "pending", showtimeId: "a", seats: ["hall-a2"], seatTickets: [{ seatId: "hall-a2", ticketTypeName: "Adult" }] },
  { id: 3, status: "confirmed", showtimeId: "b", seatTickets: [{ seatId: "hall-a5" }] },
  { id: 4, status: "cancelled", showtimeId: "a", seats: ["hall-a6"] },
  { id: 5, status: "completed", showtimeId: "a", seats: ["hall-a6"] },
];

it("unions both booking formats and applies permanent, global, and showtime blocks once", () => {
  const map = buildSeatStatusMap(bookings, seatMap, "a");
  expect(calculateBookingStatistics(map, 6)).toMatchObject({ totalSeats: 6, bookedSeats: 2, blockedSeats: 3, availableSeats: 1 });
  expect(getSeatStatus(map, "HALL-A1").booking.id).toBe(1);
  expect(map.get("hall-a2")).toMatchObject({ status: "reserved", seatTicket: { ticketTypeName: "Adult" } });
  expect(map.has("hall-a6")).toBe(false);
});

it("keeps showtime inventories independent while applying the unassigned legacy claim to both", () => {
  const map = buildSeatStatusMap(bookings, seatMap, "b");
  expect(calculateBookingStatistics(map, 6)).toMatchObject({ bookedSeats: 2, blockedSeats: 3, availableSeats: 1 });
  expect(map.has("hall-a2")).toBe(false);
  expect(map.get("hall-a5").booking.id).toBe(3);
});

it("retains permanent and global blocks even before booking data exists", () => {
  const map = buildSeatStatusMap(null, seatMap, "b");
  expect([...map.keys()].sort()).toEqual(["hall-a3", "hall-a4", "hall-a6"]);
});

it("handles numeric zero showtimes and ignores malformed seat entries", () => {
  const map = buildSeatStatusMap([
    { status: "pending", showtimeId: 0, seats: [null, {}, "hall-a1"] },
    { status: "pending", showtimeId: 1, seats: ["hall-a2"] },
  ], { blockedSeats: { 0: ["hall-a3"] } }, "0");
  expect([...map.keys()].sort()).toEqual(["hall-a1", "hall-a3"]);
});

it("marks occupancy claims that have no booking and keeps an existing booking status", () => {
  const map = buildSeatStatusMap(bookings, seatMap, "a");
  claimUnlistedOccupiedSeats(map, [" HALL-A1 ", "hall-a6", "", 4, "hall-a6"]);
  expect(map.get("hall-a1")).toMatchObject({ status: "booked", booking: { id: 1 } });
  expect(map.get("hall-a2")).toMatchObject({ status: "reserved", booking: { id: 2 } });
  expect(map.get("hall-a6")).toEqual({ status: "booked", booking: null, seatTicket: null });
});

it("leaves blocked seats in place when the occupancy list repeats them", () => {
  const map = buildSeatStatusMap(null, seatMap, "b");
  claimUnlistedOccupiedSeats(map, ["hall-a4"]);
  expect(map.get("hall-a4").status).toBe("blocked");
});

it("collects unavailable seats, permanent blocks, and only the selected showtime", () => {
  expect(collectBlockedSeatIds(seatMap, "a")).toEqual(["hall-a2", "hall-a3", "hall-a4", "hall-a5"]);
  expect(collectBlockedSeatIds(seatMap, "b")).toEqual(["hall-a3", "hall-a4", "hall-a6"]);
});

it("keeps a booking's own occupied seat editable and does not paint taken seats as reserved", () => {
  const ownSeat = unavailableSeatDetails(
    [" HALL-A1 ", "hall-a2"],
    ["Hall-A2", "Hall-A6"],
    ["hall-a1"],
    [],
  );
  expect(ownSeat.details["hall-a1"]).toBeUndefined();
  expect(ownSeat.unavailable.has("hall-a1")).toBe(false);
  expect(ownSeat.details["hall-a2"]).toEqual({ status: "booked" });
  expect(ownSeat.details["hall-a6"]).toEqual({ status: "blocked" });

  const excluded = unavailableSeatDetails(["hall-a2"], [" HALL-A2 "], ["hall-a2"], ["Hall-A2"]);
  expect(excluded.details["hall-a2"]).toEqual({ status: "booked" });
  expect(excluded.unavailable.has("hall-a2")).toBe(true);
  expect(Object.values(ownSeat.details).some((seat) => seat.status === "reserved")).toBe(false);
});
