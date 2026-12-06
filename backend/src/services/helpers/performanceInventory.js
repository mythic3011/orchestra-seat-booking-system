import { collectOccupiedSeatIdsFromBookings, mergeOccupiedSeatIds } from "./occupiedSeats.js";
import { normalizeSeatId, normalizeShowtimeKey } from "./seatOccupancy.js";
import { ValidationError } from "#utils/errors.js";
import { PERFORMANCE_STATUSES } from "#config/constants.js";

// Capacity belongs to the physical seat map. Persisted performance counters are
// summaries and must never be multiplied to recover a showtime's capacity.
export const hallCapacity = (performance) => {
  const map = performance.seatMap;
  if (Number.isInteger(map?.total) && map.total >= 0) {return map.total;}
  if (map?.indexMap) {return Object.keys(map.indexMap).length;}
  // Compatibility for records created before seat maps were stored.
  return performance.totalSeats || 0;
};

const groupByShowtime = (items, field) => {
  const groups = new Map();
  for (const item of items) {
    const key = normalizeShowtimeKey(item[field]);
    if (!groups.has(key)) {groups.set(key, []);}
    groups.get(key).push(item);
  }
  return groups;
};

const permanentBlockedSeatIds = (map) => mergeOccupiedSeatIds(
  Object.entries(map.indexMap || {})
    .filter(([, seat]) => seat.unavailable)
    .map(([id]) => id),
  map.blockedSeats?.[""] || [],
);

export const blockedSeatIds = (performance, showtimeId) => {
  const map = performance.seatMap || {};
  return mergeOccupiedSeatIds(
    permanentBlockedSeatIds(map),
    map.blockedSeats?.[normalizeShowtimeKey(showtimeId)] || [],
  );
};

/** Count seat/showtime pairs, keeping legacy unassigned claims in every showtime.
 * Bookings and occupancy rows describe the same claims and are unioned, not added.
 */
export const performanceInventory = (performance, bookings = [], occupancyRows = []) => {
  const total = hallCapacity(performance);
  const showtimes = Array.isArray(performance.showtimes) ? performance.showtimes : [];
  const definitions = showtimes.length ? showtimes : [{ id: "" }];
  const groupedBookings = groupByShowtime(bookings, "showtimeId");
  const groupedRows = groupByShowtime(occupancyRows, "showtimeKey");
  const claims = new Map();
  for (const key of new Set([...groupedBookings.keys(), ...groupedRows.keys()])) {
    claims.set(key, mergeOccupiedSeatIds(
      collectOccupiedSeatIdsFromBookings(groupedBookings.get(key) || [], performance.seatMap),
      (groupedRows.get(key) || []).map((row) => row.seatId),
    ));
  }
  const permanent = permanentBlockedSeatIds(performance.seatMap || {});
  const inventoryShowtimes = definitions.map((showtime) => {
    const key = normalizeShowtimeKey(showtime.id);
    const occupiedSeatIds = mergeOccupiedSeatIds(claims.get("") || [], claims.get(key) || []);
    const occupied = new Set(occupiedSeatIds);
    const blocked = mergeOccupiedSeatIds(permanent, performance.seatMap?.blockedSeats?.[key] || [])
      .filter((id) => !occupied.has(normalizeSeatId(id)));
    const availableSeats = Math.max(0, total - occupied.size - blocked.length);
    return {
      ...showtime,
      totalSeats: total,
      bookedSeats: occupied.size,
      blockedSeats: blocked.length,
      availableSeats,
      availabilityPercent: total ? Math.round(availableSeats / total * 10000) / 100 : 0,
      occupiedSeatIds,
    };
  });
  const summary = inventoryShowtimes.reduce((result, showtime) => {
    for (const field of ["totalSeats", "bookedSeats", "blockedSeats", "availableSeats"]) {
      result[field] += showtime[field];
    }
    return result;
  }, { totalSeats: 0, bookedSeats: 0, blockedSeats: 0, availableSeats: 0 });
  return {
    ...summary,
    capacityPerShowtime: total,
    availabilityPercent: summary.totalSeats
      ? Math.round(summary.availableSeats / summary.totalSeats * 10000) / 100 : 0,
    occupiedSeatIds: mergeOccupiedSeatIds(...inventoryShowtimes.map((item) => item.occupiedSeatIds)),
    showtimes: inventoryShowtimes,
  };
};

export const inventoryForShowtime = (inventory, showtimeId) => {
  if (showtimeId === null || showtimeId === undefined) {return inventory;}
  const showtime = inventory.showtimes.find((item) =>
    normalizeShowtimeKey(item.id) === normalizeShowtimeKey(showtimeId));
  if (!showtime) {throw new ValidationError("Invalid showtime ID");}
  return showtime;
};

export const inventoryCounts = (inventory) => ({
  totalSeats: inventory.totalSeats,
  bookedSeats: inventory.bookedSeats,
  availableSeats: inventory.availableSeats,
});

export const inventoryStatus = (performance, inventory) => {
  const { ON_SALE, SOLD_OUT } = PERFORMANCE_STATUSES;
  if (performance.status === ON_SALE || performance.status === SOLD_OUT) {
    return inventory.availableSeats === 0 ? SOLD_OUT : ON_SALE;
  }
  return performance.status;
};

export const withPerformanceInventory = (performance, bookings = [], occupancyRows = []) => {
  const inventory = performanceInventory(performance, bookings, occupancyRows);
  const { occupiedSeatIds: _occupied, showtimes, ...summary } = inventory;
  return {
    ...performance,
    ...summary,
    showtimes: (performance.showtimes || []).length ? showtimes.map(({ occupiedSeatIds: _ids, ...item }) => item) : [],
  };
};
