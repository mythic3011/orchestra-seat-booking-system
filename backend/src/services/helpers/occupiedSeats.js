import { getBookingSeatIds, normalizeSeatId } from "./seatOccupancy.js";
import { resolveSeatId } from "#utils/seatMapBuilder.js";

export const excludedSeatReviews = {
  association: "seatReviews",
  attributes: ["seatId"],
  where: { excludedFromOccupancy: true, resolvedAt: null },
  required: false,
};

export const mergeOccupiedSeatIds = (...lists) =>
  [...new Set(lists.flat().filter(Boolean).map(normalizeSeatId))];

export const collectOccupiedSeatIdsFromBookings = (bookings = [], seatMap) =>
  [...new Set(bookings.flatMap((booking) => {
    const excluded = new Set(booking.seatReviews?.map((review) => review.seatId));
    return getBookingSeatIds(booking)
      .map((id) => resolveSeatId(seatMap, id)?.fullId || id)
      .filter((id) => !excluded.has(id));
  }))];
