import { ConflictError, BadRequestError } from "#utils/errors.js";
import { normalizeSeatId, normalizeShowtimeKey } from "./seatOccupancy.js";
import { collectOccupiedSeatIdsFromBookings } from "./occupiedSeats.js";

// Seat claims and manual blocks must keep their identity during layout edits.
export const prepareSeatMapReplacement = (performance, template, bookings, occupancyRows) => {
  const blocked = Object.values(performance.seatMap?.blockedSeats || {}).flat();
  const protectedIds = new Set([
    ...collectOccupiedSeatIdsFromBookings(bookings, performance.seatMap),
    ...occupancyRows.map((row) => row.seatId), ...blocked,
  ].map(normalizeSeatId));
  const removed = [...protectedIds].filter((id) => !Object.hasOwn(template.indexMap || {}, id));
  if (removed.length) {
    throw new ConflictError("Cannot remove booked or blocked seats from the seat map");
  }
  const map = globalThis.structuredClone(template);
  if (performance.seatMap?.blockedSeats) {
    map.blockedSeats = globalThis.structuredClone(performance.seatMap.blockedSeats);
  }
  return map;
};

export const assertShowtimeClaimsRetained = (performance, nextShowtimes, bookings, occupancyRows) => {
  const keys = nextShowtimes.map((showtime) => normalizeShowtimeKey(showtime.id));
  if (keys.some((key) => !key.trim()) || new Set(keys).size !== keys.length) {
    throw new BadRequestError("Showtimes must have distinct, non-empty IDs");
  }
  const retained = new Set(keys.length ? keys : [""]);
  const claimKeys = [
    ...bookings.map((booking) => normalizeShowtimeKey(booking.showtimeId)),
    ...occupancyRows.map((row) => normalizeShowtimeKey(row.showtimeKey)),
    ...Object.entries(performance.seatMap?.blockedSeats || {})
      .filter(([, seats]) => seats.length).map(([key]) => key),
  ];
  if (claimKeys.some((key) => key && !retained.has(key))) {
    throw new ConflictError("Cannot remove a showtime with active seat claims or blocked seats");
  }
};
