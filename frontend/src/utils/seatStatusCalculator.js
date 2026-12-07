import { escapeHtml } from "@utils/utils.js";

/**
 * Seat Status Calculator Utility
 *
 * Processes booking data and generates seat status maps for seat map visualization.
 * Provides color coding and tooltip formatting for booked seats.
 */

import { getSeatStatusColor } from "./colors.js";
import { bookingMatchesShowtime } from "./bookingInventory.js";
import { getPricingSectionName } from "./booking/pricing.js";

/**
 * Build seat status map from bookings and blocked seats
 * Optimized for large venues with many bookings
 *
 * @param {Array} bookings - Array of booking objects with seatTickets
 * @param {Object} seatMap - Performance seat map configuration
 * @param {string} showtimeId - Optional showtime ID to get blocked seats for specific showtime
 * @returns {Map} Map of seatId -> {status, booking, seatTicket}
 */
export function buildSeatStatusMap(bookings, seatMap, showtimeId = null) {
  const statusMap = new Map();
  const normalizeSeatId = (id) => typeof id === "string" ? id.trim().toLowerCase() : "";

  for (const booking of Array.isArray(bookings) ? bookings : []) {
    if (!booking || !["pending", "confirmed"].includes(booking.status) ||
        !bookingMatchesShowtime(booking, showtimeId)) {continue;}
    const status = booking.status === "pending" ? "reserved" : "booked";
    const bookingInfo = {
      id: booking.id,
      bookingReference: booking.bookingReference,
      userName: booking.userName,
      userEmail: booking.userEmail,
      status: booking.status,
      bookingDate: booking.bookingDate || booking.createdAt,
    };
    // New ticket data replaces the legacy representation of the same seat.
    const entries = [
      ...(Array.isArray(booking.seats) ? booking.seats : []),
      ...(Array.isArray(booking.seatTickets) ? booking.seatTickets : []),
    ];
    for (const entry of entries) {
      const seatId = normalizeSeatId(typeof entry === "string" ? entry : entry?.fullId || entry?.seatId || entry?.id);
      if (!seatId) {continue;}
      statusMap.set(seatId, {
        status,
        booking: bookingInfo,
        seatTicket: typeof entry === "object" ? { ...entry, seatId } : { seatId },
      });
    }
  }

  const markBlocked = (id) => {
    const seatId = normalizeSeatId(id);
    if (seatId && !statusMap.has(seatId)) {
      statusMap.set(seatId, { status: "blocked", booking: null, seatTicket: null });
    }
  };
  for (const [id, seat] of Object.entries(seatMap?.indexMap || {})) {
    if (seat.unavailable) {markBlocked(id);}
  }
  const blocked = seatMap?.blockedSeats || {};
  const groups = showtimeId === null || showtimeId === undefined
    ? Object.values(blocked)
    : [blocked[""], blocked[String(showtimeId)]];
  for (const seats of groups) {
    for (const id of Array.isArray(seats) ? seats : []) {markBlocked(id);}
  }
  return statusMap;
}

export function normalizeOccupiedSeatIds(occupiedSeatIds) {
  const seen = new Set();
  const normalized = [];
  for (const id of Array.isArray(occupiedSeatIds) ? occupiedSeatIds : []) {
    const seatId = typeof id === "string" ? id.trim().toLowerCase() : "";
    if (!seatId || seen.has(seatId)) {continue;}
    seen.add(seatId);
    normalized.push(seatId);
  }
  normalized.sort();
  return normalized;
}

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
 */
export function unavailableSeatDetails(occupiedSeatIds, blockedSeatIds, selectedIds, excludedIds) {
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

export function showtimeClaimMap(bookings, seatMap, showtimeId, occupiedByShowtime) {
  const map = buildSeatStatusMap(bookings, seatMap, showtimeId);
  if (!(occupiedByShowtime instanceof Map)) {return map;}
  const ids = occupiedByShowtime.get(String(showtimeId));
  if (!Array.isArray(ids)) {return null;}
  return claimUnlistedOccupiedSeats(map, ids);
}

/**
 * Mark occupancy-table claims that have no booking row.
 * Existing booking statuses, including reserved, stay in place.
 * The returned map is the same map that was passed in.
 *
 * @param {Map} statusMap - Seat status map from bookings and blocks
 * @param {Array} occupiedSeatIds - Occupied seat ids for this showtime
 * @returns {Map} The same status map, with unlisted claims marked booked
 */
export function claimUnlistedOccupiedSeats(statusMap, occupiedSeatIds) {
  const map = statusMap instanceof Map ? statusMap : new Map();
  for (const seatId of normalizeOccupiedSeatIds(occupiedSeatIds)) {
    if (map.has(seatId)) {continue;}
    map.set(seatId, { status: "booked", booking: null, seatTicket: null });
  }
  return map;
}

/**
 * Get seat color based on status
 *
 * @param {string} status - Seat status (available, booked, reserved, blocked)
 * @returns {string} Color code (RGB string)
 */
export function getSeatColor(status) {
  // Map status to color using existing color utility
  const colorMap = {
    available: "available",
    booked: "booked",
    reserved: "reserved",
    blocked: "blocked",
  };

  const mappedStatus = colorMap[status] || "available";
  return getSeatStatusColor(mappedStatus);
}

/**
 * Format booking tooltip content
 *
 * @param {Object} booking - Booking object with reference, customer info
 * @param {Object} seatTicket - Seat ticket object with ticket type and price
 * @returns {string} HTML tooltip content
 */
export function formatBookingTooltip(booking, seatTicket, displayStatus) {
  if (!booking || !seatTicket) {
    return "";
  }

  const bookingRef = booking.bookingReference || booking.id || "N/A";
  const customerName = booking.userName || booking.customerName || "Unknown";
  const ticketType = seatTicket.ticketTypeName || "Standard";
  const price = seatTicket.price || 0;
  const seatLabel = seatTicket.seatLabel || "";
  const bookingStatus = booking.status || "confirmed";

  const formattedPrice = `HKD ${price.toFixed(2)}`;

  const statusColors = {
    confirmed: "green",
    pending: "amber",
    cancelled: "red",
    completed: "blue"
  };
  const statusColor = statusColors[bookingStatus] || "gray";

  let expirationHtml = "";
  if (displayStatus === "reserved" && bookingStatus === "pending") {
    const reservationTimeout = 15;
    const bookingDate = booking.bookingDate ? new Date(booking.bookingDate) : new Date();
    const expirationDate = new Date(bookingDate.getTime() + reservationTimeout * 60000);
    const now = new Date();
    const minutesRemaining = Math.max(0, Math.floor((expirationDate - now) / 60000));

    const formattedExpiration = expirationDate.toLocaleString("en-HK", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const expirationColor = minutesRemaining <= 5 ? "red" : "amber";

    expirationHtml = `
      <div class="flex justify-between gap-3 pt-1 border-t border-gray-200">
        <span class="text-gray-500">Expires At:</span>
        <span class="font-medium text-${expirationColor}-600">${formattedExpiration}</span>
      </div>
      <div class="flex justify-between gap-3">
        <span class="text-gray-500">Time Left:</span>
        <span class="font-semibold text-${expirationColor}-600">${minutesRemaining} min</span>
      </div>
    `;
  }

  const tooltipHTML = `
    <div class="booking-tooltip text-left text-sm">
      <div class="flex items-center gap-2 mb-2">
        <div class="w-3 h-3 rounded-full bg-${statusColor}-500"></div>
        <div class="font-semibold text-${statusColor}-700 capitalize">${escapeHtml(displayStatus || bookingStatus)}</div>
      </div>
      <div class="text-xs space-y-1">
        <div class="flex justify-between gap-3">
          <span class="text-gray-500">Seat:</span>
          <span class="font-medium">${escapeHtml(seatLabel)}</span>
        </div>
        <div class="flex justify-between gap-3">
          <span class="text-gray-500">Booking ID:</span>
          <span class="font-mono text-xs font-medium">${escapeHtml(bookingRef)}</span>
        </div>
        <div class="flex justify-between gap-3">
          <span class="text-gray-500">Customer:</span>
          <span class="font-medium">${escapeHtml(customerName)}</span>
        </div>
        <div class="flex justify-between gap-3">
          <span class="text-gray-500">Ticket Type:</span>
          <span class="font-medium">${escapeHtml(ticketType)}</span>
        </div>
        <div class="flex justify-between gap-3">
          <span class="text-gray-500">Price:</span>
          <span class="font-semibold text-${statusColor}-600">${formattedPrice}</span>
        </div>
        ${expirationHtml}
      </div>
    </div>
  `.trim();

  return tooltipHTML;
}

/**
 * Get seat status from status map
 *
 * @param {Map} statusMap - Seat status map
 * @param {string} seatId - Seat identifier
 * @returns {Object|null} Seat status object or null if not found
 */
export function getSeatStatus(statusMap, seatId) {
  if (!statusMap || !seatId) {
    return null;
  }

  return statusMap.get(String(seatId).trim().toLowerCase()) || null;
}

/**
 * Check if seat is available
 *
 * @param {Map} statusMap - Seat status map
 * @param {string} seatId - Seat identifier
 * @returns {boolean} True if seat is available
 */
export function isSeatAvailable(statusMap, seatId) {
  const seatStatus = getSeatStatus(statusMap, seatId);
  return !seatStatus || seatStatus.status === "available";
}

/**
 * Check if seat is booked
 *
 * @param {Map} statusMap - Seat status map
 * @param {string} seatId - Seat identifier
 * @returns {boolean} True if seat is booked
 */
export function isSeatBooked(statusMap, seatId) {
  const seatStatus = getSeatStatus(statusMap, seatId);
  return seatStatus && (seatStatus.status === "booked" || seatStatus.status === "reserved");
}

/**
 * Get all booked seats from status map
 *
 * @param {Map} statusMap - Seat status map
 * @returns {Array} Array of seat IDs that are booked
 */
export function getBookedSeats(statusMap) {
  if (!statusMap) {
    return [];
  }

  const bookedSeats = [];

  statusMap.forEach((seatStatus, seatId) => {
    if (seatStatus.status === "booked" || seatStatus.status === "reserved") {
      bookedSeats.push(seatId);
    }
  });

  return bookedSeats;
}

/**
 * Calculate booking statistics from status map
 *
 * @param {Map} statusMap - Seat status map
 * @param {number} totalSeats - Total number of seats in venue
 * @returns {Object} Statistics object with counts and percentages
 */
export function calculateBookingStatistics(statusMap, totalSeats) {
  const bookedSeats = getBookedSeats(statusMap);
  const bookedCount = bookedSeats.length;

  let blockedCount = 0;
  if (statusMap) {
    statusMap.forEach((seatStatus) => {
      if (seatStatus.status === "blocked") {
        blockedCount++;
      }
    });
  }

  const availableCount = Math.max(0, totalSeats - bookedCount - blockedCount);
  const occupancyPercentage = totalSeats > 0
    ? Math.round(((bookedCount + blockedCount) / totalSeats) * 100)
    : 0;

  return {
    totalSeats,
    bookedSeats: bookedCount,
    blockedSeats: blockedCount,
    availableSeats: availableCount,
    occupancyPercentage,
    isHighOccupancy: occupancyPercentage > 80,
  };
}

export function buildSeatDetails(seatMap, statusMap, pricingSections) {
  const seatDetails = {};

  if (!seatMap?.indexMap) {
    return seatDetails;
  }

  const pricingArray = Array.isArray(pricingSections) ? pricingSections : [];
  const pricingByName = new Map();
  const pricingByTier = new Map();
  pricingArray.forEach((pricing, index) => {
    const sectionName = getPricingSectionName(pricing);
    const tier = pricing?.tier;
    const entry = { pricing, index };
    if (sectionName) {
      const name = sectionName.toLowerCase();
      if (!pricingByName.has(name)) {pricingByName.set(name, entry);}
    }
    if (typeof tier === "string" && tier) {
      const key = tier.toLowerCase();
      if (!pricingByTier.has(key)) {pricingByTier.set(key, entry);}
    }
  });

  Object.entries(seatMap.indexMap).forEach(([fullId, seatData]) => {
    const seatStatus = getSeatStatus(statusMap, fullId);
    const sectionName = seatData.sectionName || seatData.section;
    const tier = seatData.tier;

    let price = 0;
    const byName = sectionName ? pricingByName.get(sectionName.toLowerCase()) : undefined;
    const byTier = tier ? pricingByTier.get(tier.toLowerCase()) : undefined;
    // Array.find previously chose the first matching name OR tier, not name first.
    let match = byName;
    if (!match || (byTier && byTier.index < match.index)) {match = byTier;}
    const pricing = match?.pricing;

    if (pricing) {
      price = parseFloat(pricing.basePrice) || 0;
    }

    seatDetails[fullId] = {
      status: seatStatus?.status || "available",
      booking: seatStatus?.booking,
      seatTicket: seatStatus?.seatTicket,
      tier: tier,
      section: sectionName,
      price: price,
    };
  });

  return seatDetails;
}
