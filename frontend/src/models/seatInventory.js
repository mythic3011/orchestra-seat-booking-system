/**
 * Shared seat inventory shapes for maps and booking editors.
 * Occupied ids describe claims, not their payment or reservation status.
 * Pending/confirmed booking metadata remains owned by buildSeatStatusMap.
 *
 * @typedef {{unavailable?: boolean}} InventorySeat
 * @typedef {{indexMap?: Object<string, InventorySeat>, blockedSeats?: Object<string, string[]>}} SeatInventoryMap
 * @typedef {{status: "booked" | "blocked"}} UnavailableSeatDetail
 * @typedef {{details: Object<string, UnavailableSeatDetail>, unavailable: Set<string>}} UnavailableSeats
 */

/** @param {unknown} id @returns {string} Empty for non-string ids. */
export const normalizeSeatId = (id) => typeof id === "string" ? id.trim().toLowerCase() : "";

/** @param {unknown} occupiedSeatIds @returns {string[]} Sorted unique normalized ids. */
export function normalizeOccupiedSeatIds(occupiedSeatIds) {
  const seen = new Set();
  const normalized = [];
  for (const id of Array.isArray(occupiedSeatIds) ? occupiedSeatIds : []) {
    const seatId = normalizeSeatId(id);
    if (!seatId || seen.has(seatId)) {continue;}
    seen.add(seatId);
    normalized.push(seatId);
  }
  normalized.sort();
  return normalized;
}

/**
 * Permanent blocks plus one showtime; an absent showtime selects permanent blocks only.
 * @param {SeatInventoryMap | null | undefined} seatMap
 * @param {string | number | null | undefined} showtimeId
 * @returns {string[]}
 */
export function collectBlockedSeatIds(seatMap, showtimeId) {
  const map = seatMap || {};
  const blocked = map.blockedSeats || {};
  const showtimeKey = showtimeId === undefined || showtimeId === null ? "" : String(showtimeId);
  return normalizeOccupiedSeatIds([
    ...Object.entries(map.indexMap || {}).flatMap(([id, seat]) => seat?.unavailable ? [id] : []),
    ...(Array.isArray(blocked[""]) ? blocked[""] : []),
    ...(showtimeKey && Array.isArray(blocked[showtimeKey]) ? blocked[showtimeKey] : []),
  ]);
}

/**
 * Seats the editor must not offer. A selected occupied seat stays editable
 * unless a review excluded it. An occupied seat is booked, and a block does not replace it.
 * @param {string[]} occupiedSeatIds
 * @param {string[]} blockedSeatIds
 * @param {string[]} selectedIds
 * @param {string[]} excludedIds
 * @returns {UnavailableSeats}
 */
export function unavailableSeatDetails(occupiedSeatIds, blockedSeatIds, selectedIds = [], excludedIds = []) {
  const selected = new Set(normalizeOccupiedSeatIds(selectedIds));
  const excluded = new Set(normalizeOccupiedSeatIds(excludedIds));
  const details = {};
  const unavailable = new Set();
  for (const id of normalizeOccupiedSeatIds(occupiedSeatIds)) {
    if (selected.has(id) && !excluded.has(id)) {continue;}
    details[id] = { status: "booked" };
    unavailable.add(id);
  }
  for (const id of normalizeOccupiedSeatIds(blockedSeatIds)) {
    unavailable.add(id);
    if (!details[id]) {details[id] = { status: "blocked" };}
  }
  return { details, unavailable };
}
