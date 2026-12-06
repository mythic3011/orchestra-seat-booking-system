/**
 * @file performanceService.js
 * @description Performance management service handling CRUD operations, seat availability, and pricing
 * @author LI Ning 25127563d
 * @author SHEK chinhei 25017482d
 * @dependency sequelize - Database ORM
 * @dependency #models/Performance.js - Performance model
 * @dependency #models/Venue.js - Venue model
 * @dependency #models/Booking.js - Booking model
 * @see #controllers/performanceController.js
 */

import { Op } from "sequelize";
import { Performance, Venue, Booking, SeatOccupancy } from "#models/index.js";
import { normalizeShowtimeKey, OCCUPYING_BOOKING_STATUSES } from "./helpers/seatOccupancy.js";
import {
  collectOccupiedSeatIdsFromBookings,
  excludedSeatReviews,
  mergeOccupiedSeatIds,
} from "./helpers/occupiedSeats.js";
import { buildSeatMapFromVenueLayout } from "#utils/seatMapBuilder.js";
import { buildWhereClause } from "./helpers/filters.js";
import { pageWindow } from "#utils/pagination.js";
import { findEntityOrThrow } from "./helpers/entityHelpers.js";
import { buildPricingSectionsFromVenue } from "./helpers/pricingSectionBuilder.js";
import logger from "#config/logger.js";

const availabilityCache = new Map();
const CACHE_TTL = 30000;

/**
 * @param {string} performanceId
 * @returns {Promise<Object|null>}
 */
export const updatePerformanceStatusByAvailability = async (performanceId, { transaction } = {}) => {
  try {
    const performance = await Performance.findByPk(performanceId, {
      transaction,
      include: [{
        model: Venue,
        as: "venue",
      }],
    });

    if (!performance) {
      logger.warn(`Performance ${performanceId} not found for status update`);
      return null;
    }

    const totalSeats = performance.totalSeats || 0;
    if (totalSeats === 0) {
      return performance;
    }

    const bookings = await Booking.findAll({
      where: {
        performanceId: performance.id,
        status: { [Op.in]: OCCUPYING_BOOKING_STATUSES },
      },
      attributes: ["seats", "seatTickets"],
      include: [excludedSeatReviews],
      transaction,
    });

    const totalBookedSeats = bookings.reduce(
      (total, booking) => total + collectOccupiedSeatIdsFromBookings([booking], performance.seatMap).length,
      0
    );

    const blockedSeatsSet = new Set();
    if (performance.seatMap?.blockedSeats) {
      Object.values(performance.seatMap.blockedSeats).forEach(blockedList => {
        if (Array.isArray(blockedList)) {
          blockedList.forEach(seatId => blockedSeatsSet.add(seatId));
        }
      });
    }
    const totalBlockedSeats = blockedSeatsSet.size;

    const availableSeats = Math.max(0, totalSeats - totalBookedSeats - totalBlockedSeats);
    const occupancyPercentage = totalSeats > 0 ? (totalBookedSeats + totalBlockedSeats) / totalSeats : 0;

    let newStatus = performance.status;
    const currentStatus = performance.status;

    if (availableSeats === 0) {
      newStatus = "sold_out";
    } else if (currentStatus === "sold_out" && availableSeats > 0) {
      newStatus = "on_sale";
    } else if (occupancyPercentage >= 0.9 && currentStatus !== "sold_out") {
      newStatus = "on_sale";
    }

    if (newStatus !== currentStatus) {
      await performance.update({
        status: newStatus,
        availableSeats,
        bookedSeats: totalBookedSeats,
      }, { transaction });

      logger.info(`Performance status auto-updated`, {
        performanceId: performance.id,
        oldStatus: currentStatus,
        newStatus,
        totalSeats,
        bookedSeats: totalBookedSeats,
        blockedSeats: totalBlockedSeats,
        availableSeats,
        occupancyPercentage: Math.round(occupancyPercentage * 100),
      });
    } else {
      await performance.update({
        availableSeats,
        bookedSeats: totalBookedSeats,
      }, { transaction });
    }

    return performance;
  } catch (error) {
    logger.error(`Error updating performance status by availability`, {
      performanceId,
      error: error.message,
    });
    throw error;
  }
};

/**
 * @param {Object} [filters={}]
 * @param {string} [filters.status]
 * @param {string} [filters.search]
 * @param {string} [filters.dateFrom]
 * @param {string} [filters.dateTo]
 * @param {string} [filters.venueId]
 * @returns {Promise<Array>}
 */
export const getAllPerformances = async (filters = {}) => {
  const where = buildWhereClause(filters, {
    statusField: "status",
    searchFields: ["title", "composer", "conductor", "orchestra"],
    dateField: "date",
    additionalFilters: (f) => (f.venueId ? { venueId: f.venueId } : {}),
  });

  const page = pageWindow(filters);
  const query = {
    where,
    include: [
      {
        model: Venue,
        as: "venue",
        attributes: ["id", "name", "address", "capacity", "layout"],
      },
    ],
    order: [["date", "ASC"]],
    ...(page && { limit: page.limit, offset: page.offset, distinct: true }),
  };
  const found = page ? await Performance.findAndCountAll(query) : null;
  const performances = found ? found.rows : await Performance.findAll(query);

  const performancesWithAvailability = await Promise.all(
    performances.map(async (performance) => {
      const perfData = performance.toJSON();

      if (perfData.showtimes && Array.isArray(perfData.showtimes)) {
        const bookings = await Booking.findAll({
          where: {
            performanceId: performance.id,
            status: { [Op.in]: OCCUPYING_BOOKING_STATUSES },
          },
          attributes: ["showtimeId", "seats", "seatTickets"],
          include: [excludedSeatReviews],
        });

        const showtimeBookings = {};
        for (const booking of bookings) {
          const showtimeId = booking.showtimeId;
          if (!showtimeId) {
            continue;
          }

          if (!showtimeBookings[showtimeId]) {
            showtimeBookings[showtimeId] = new Set();
          }

          for (const seatId of collectOccupiedSeatIdsFromBookings([booking], performance.seatMap)) {
            showtimeBookings[showtimeId].add(seatId);
          }
        }

        perfData.showtimes = perfData.showtimes.map((showtime) => {
          const bookedSeats = showtimeBookings[showtime.id]?.size || 0;
          const totalSeats = perfData.totalSeats || 0;
          
          let blockedSeats = 0;
          if (perfData.seatMap?.blockedSeats?.[showtime.id]) {
            blockedSeats = perfData.seatMap.blockedSeats[showtime.id].length;
          }
          
          const availableSeats = Math.max(0, totalSeats - bookedSeats - blockedSeats);

          return {
            ...showtime,
            totalSeats,
            bookedSeats,
            blockedSeats,
            availableSeats,
          };
        });
      }

      return perfData;
    })
  );

  return {
    performances: performancesWithAvailability,
    total: found ? found.count : performances.length,
    page: page?.page ?? 1,
    limit: page?.limit ?? performances.length,
  };
};

/**
 * @param {Object} [filters={}]
 * @param {string} [filters.status]
 * @param {string} [filters.genre]
 * @param {string} [filters.venueId]
 * @param {string} [filters.search]
 * @param {string} [filters.dateFrom]
 * @param {string} [filters.dateTo]
 * @returns {Promise<Array>}
 */
export const filterPerformances = async (filters = {}) => {
  const where = {};

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.genre) {
    where.genre = { [Op.iLike]: `%${filters.genre}%` };
  }

  if (filters.venueId) {
    where.venueId = filters.venueId;
  }

  if (filters.search) {
    where[Op.or] = [
      { title: { [Op.iLike]: `%${filters.search}%` } },
      { composer: { [Op.iLike]: `%${filters.search}%` } },
      { conductor: { [Op.iLike]: `%${filters.search}%` } },
      { orchestra: { [Op.iLike]: `%${filters.search}%` } },
    ];
  }

  if (filters.dateFrom) {
    where.date = {
      ...(where.date || {}),
      [Op.gte]: new Date(filters.dateFrom),
    };
  }

  if (filters.dateTo) {
    where.date = {
      ...(where.date || {}),
      [Op.lte]: new Date(filters.dateTo),
    };
  }

  const performances = await Performance.findAll({
    where,
    include: [
      {
        model: Venue,
        as: "venue",
        attributes: ["id", "name", "address", "capacity", "layout"],
      },
    ],
    order: [["date", "ASC"]],
  });

  return performances.map((p) => p.toJSON());
};

/**
 * @param {string} query
 * @returns {Promise<Array>}
 */
export const autocompletePerformances = async (query) => {
  const where = {
    [Op.or]: [
      { title: { [Op.iLike]: `%${query}%` } },
      { composer: { [Op.iLike]: `%${query}%` } },
    ],
  };

  const performances = await Performance.findAll({
    where,
    include: [
      {
        model: Venue,
        as: "venue",
        attributes: ["id", "name"],
      },
    ],
    attributes: ["id", "title", "composer"],
    limit: 10,
    order: [["date", "DESC"]],
  });

  return performances.map((p) => p.toJSON());
};

/**
 * @param {string} id
 * @returns {Promise<Object>}
 * @throws {Error}
 */
export const getPerformanceById = async (id) => {
  const performance = await Performance.findByPk(id, {
    include: [
      {
        model: Venue,
        as: "venue",
      },
    ],
  });

  if (!performance) {
    throw new Error("Performance not found");
  }

  return performance;
};

/**
 * @param {Array} showtimes
 * @param {string} performanceId
 * @returns {Array}
 */
const generateShowtimeIds = (showtimes, performanceId) => {
  const timestamp = Date.now();
  return showtimes.map((showtime, index) => ({
    ...showtime,
    id: `showtime_${performanceId}_${timestamp}_${index}`,
  }));
};

/**
 * @param {Object} performanceData
 * @param {string} performanceData.title
 * @param {string} performanceData.venueId
 * @param {Array} [performanceData.showtimes]
 * @param {Array} [performanceData.pricingSections]
 * @returns {Promise<Object>}
 * @throws {Error}
 */
export const createPerformance = async (performanceData) => {
  logger.info("Starting performance creation", {
    title: performanceData.title,
    venueId: performanceData.venueId,
    showtimeCount: performanceData.showtimes?.length || 0,
  });

  const venue = await findEntityOrThrow(Venue, performanceData.venueId, "Venue not found");

  const seatMap = buildSeatMapFromVenueLayout(venue.layout || {});
  const total = seatMap.total || 0;

  const { id: _id, ...dataWithoutId } = performanceData;

  const pricingSections = buildPricingSectionsFromVenue(
    venue.layout,
    performanceData.pricingSections || []
  );

  const performance = await Performance.create({
    ...dataWithoutId,
    venueName: venue.name,
    seatMap,
    pricingSections,
    totalSeats: total,
    availableSeats: total,
    bookedSeats: 0,
    seatMapVersion: 1,
  });

  logger.info("Performance created successfully", {
    performanceId: performance.id,
    title: performance.title,
    totalSeats: total,
  });

  if (performance.showtimes && Array.isArray(performance.showtimes) && performance.showtimes.length > 0) {
    logger.debug("Generating showtime IDs", {
      performanceId: performance.id,
      showtimeCount: performance.showtimes.length,
      showtimesBeforeGeneration: performance.showtimes.map(st => ({
        dateTime: st.dateTime,
        hasId: !!st.id,
      })),
    });

    const showtimesWithIds = generateShowtimeIds(performance.showtimes, performance.id);
    await performance.update({ showtimes: showtimesWithIds });
    
    logger.info("Showtime IDs generated and saved", {
      performanceId: performance.id,
      showtimeCount: showtimesWithIds.length,
      showtimeIds: showtimesWithIds.map(st => st.id),
      showtimes: showtimesWithIds.map(st => ({
        id: st.id,
        dateTime: st.dateTime,
        totalSeats: st.totalSeats,
        availableSeats: st.availableSeats,
      })),
    });
  } else {
    logger.warn("Performance created without showtimes", {
      performanceId: performance.id,
      title: performance.title,
    });
  }

  return performance;
};

/**
 * @param {string} id
 * @param {Object} updates
 * @param {string} [updates.image]
 * @param {string} [updates.venueId]
 * @returns {Promise<Object>}
 * @throws {Error}
 */
export const updatePerformance = async (id, updates) => {
  const performance = await findEntityOrThrow(Performance, id, "Performance not found");

  const preservedFields = preserveTimeFields(updates, performance);

  if (updates.image === null || updates.image === "") {
    if (performance.image && performance.image.startsWith("/uploads/")) {
      await deletePerformanceImage(performance.image);
    }
    updates.image = null;
  }

  if (updates.venueId && updates.venueId !== performance.venueId) {
    const venue = await findEntityOrThrow(Venue, updates.venueId, "Venue not found");
    updates.venueName = venue.name;
    const seatMap = buildSeatMapFromVenueLayout(venue.layout || {});
    const total = seatMap.total || 0;
    updates.seatMap = seatMap;
    updates.totalSeats = total;
    updates.availableSeats = Math.max(0, total - (performance.bookedSeats || 0));
    updates.seatMapVersion = (performance.seatMapVersion || 0) + 1;
  }

  await performance.update(updates);

  if (preservedFields.length > 0) {
    logger.info("Time fields preserved during update", {
      performanceId: id,
      preservedFields,
      action: "time_field_preservation",
    });
  }

  return performance;
};

const TIME_FIELDS = ["date"];

/**
 * @param {Object} updates
 * @param {Object} existingRecord
 * @returns {Array}
 */
const preserveTimeFields = (updates, existingRecord) => {
  const preservedFields = [];

  for (const field of TIME_FIELDS) {
    if (!(field in updates) || updates[field] === undefined) {
      continue;
    }

    if (updates[field] === "" || updates[field] === null) {
      const existingValue = existingRecord[field];
      if (existingValue !== null && existingValue !== undefined) {
        updates[field] = existingValue;
        preservedFields.push({
          field,
          preservedValue: existingValue,
          reason: "empty_value_in_request",
        });
      }
    }
  }

  if (updates.showtimes && Array.isArray(updates.showtimes)) {
    const existingShowtimes = existingRecord.showtimes || [];

    updates.showtimes = updates.showtimes.map((showtime, index) => {
      const existingShowtime = existingShowtimes.find(
        (es) => es.id === showtime.id
      ) || existingShowtimes[index];

      if (!existingShowtime) {
        return showtime;
      }

      const preservedShowtime = { ...showtime };

      if (showtime.date === "" || showtime.date === null || showtime.date === undefined) {
        if (existingShowtime.date) {
          preservedShowtime.date = existingShowtime.date;
          preservedFields.push({
            field: `showtimes[${index}].date`,
            preservedValue: existingShowtime.date,
            reason: "empty_value_in_request",
          });
        }
      }

      if (showtime.time === "" || showtime.time === null || showtime.time === undefined) {
        if (existingShowtime.time) {
          preservedShowtime.time = existingShowtime.time;
          preservedFields.push({
            field: `showtimes[${index}].time`,
            preservedValue: existingShowtime.time,
            reason: "empty_value_in_request",
          });
        }
      }

      return preservedShowtime;
    });
  }

  return preservedFields;
};

/**
 * @param {string} id
 * @returns {Promise<boolean>}
 * @throws {Error}
 */
export const deletePerformance = async (id) => {
  const performance = await findEntityOrThrow(Performance, id, "Performance not found");

  await Booking.destroy({ where: { performanceId: id } });

  if (performance.image && performance.image.startsWith("/uploads/")) {
    await deletePerformanceImage(performance.image);
  }

  await performance.destroy();

  return true;
};

/**
 * @param {string} id
 * @param {string|null} [showtimeId=null]
 * @returns {Promise<Object>}
 * @throws {Error}
 */
export const getPerformanceAvailability = async (id, showtimeId = null, { transaction, excludeBookingId } = {}) => {
  const cacheKey = `${id}-${showtimeId || "all"}`;
  const useCache = !transaction && excludeBookingId === undefined;
  const cached = useCache ? availabilityCache.get(cacheKey) : null;

  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  const performance = await Performance.findByPk(id, { transaction });

  if (!performance) {
    throw new Error("Performance not found");
  }

  const bookingsWhere = {
    performanceId: id,
    status: { [Op.in]: OCCUPYING_BOOKING_STATUSES },
  };
  if (excludeBookingId !== undefined) {
    bookingsWhere.id = { [Op.ne]: excludeBookingId };
  }

  if (showtimeId) {
    bookingsWhere.showtimeId = showtimeId;
  }

  const bookings = await Booking.findAll({
    where: bookingsWhere,
    attributes: ["seats", "seatTickets"],
    include: [excludedSeatReviews],
    transaction,
  });

  const occupancyWhere = { performanceId: id };
  if (excludeBookingId !== undefined) {
    occupancyWhere.bookingId = { [Op.ne]: excludeBookingId };
  }
  if (showtimeId) {
    occupancyWhere.showtimeKey = normalizeShowtimeKey(showtimeId);
  }
  const occupancyRows = await SeatOccupancy.findAll({
    where: occupancyWhere,
    attributes: ["seatId"],
    transaction,
  });

  const occupiedSeatIds = mergeOccupiedSeatIds(
    occupancyRows.map((row) => row.seatId),
    collectOccupiedSeatIdsFromBookings(bookings, performance.seatMap)
  );
  const bookedSeatIds = new Set(occupiedSeatIds);

  let blockedSeatsCount = 0;
  if (performance.seatMap?.blockedSeats) {
    if (showtimeId && performance.seatMap.blockedSeats[showtimeId]) {
      blockedSeatsCount = performance.seatMap.blockedSeats[showtimeId].length;
    } else if (!showtimeId) {
      const blockedSeatsSet = new Set();
      Object.values(performance.seatMap.blockedSeats).forEach(blockedList => {
        if (Array.isArray(blockedList)) {
          blockedList.forEach(seatId => blockedSeatsSet.add(seatId));
        }
      });
      blockedSeatsCount = blockedSeatsSet.size;
    }
  }

  const bookedSeatsCount = bookedSeatIds.size;
  const availableSeats = Math.max(0, performance.totalSeats - bookedSeatsCount - blockedSeatsCount);
  const availabilityPercent =
    performance.totalSeats > 0 ? (availableSeats / performance.totalSeats) * 100 : 0;

  const result = {
    totalSeats: performance.totalSeats,
    bookedSeats: bookedSeatsCount,
    blockedSeats: blockedSeatsCount,
    availableSeats,
    availabilityPercent: Math.round(availabilityPercent * 100) / 100,
    occupiedSeatIds,
  };

  if (useCache) {
    availabilityCache.set(cacheKey, {
      data: result,
      timestamp: Date.now(),
    });
  }

  return result;
};

export const invalidatePerformanceAvailability = (performanceId) => {
  const cacheKeyPattern = `${performanceId}-`;
  for (const key of availabilityCache.keys()) {
    if (key.startsWith(cacheKeyPattern)) {
      availabilityCache.delete(key);
    }
  }
};

/**
 * @param {string} performanceId
 * @returns {Promise<Object>}
 */
export const updatePerformanceAvailability = async (performanceId) => {
  invalidatePerformanceAvailability(performanceId);
  const availability = await getPerformanceAvailability(performanceId);

  await Performance.update(
    {
      availableSeats: availability.availableSeats,
      bookedSeats: availability.bookedSeats,
    },
    {
      where: { id: performanceId },
    }
  );

  return availability;
};

export const getBookedSeats = async (performanceId, showtimeId) => {
  const { occupiedSeatIds } = await getPerformanceAvailability(performanceId, showtimeId);
  return Object.fromEntries(occupiedSeatIds.map((id) => [id, { status: "booked" }]));
};

/**
 * @param {string} id
 * @returns {Promise<Object>}
 * @throws {Error}
 */
export const rebuildSeatMap = async (id) => {
  const performance = await Performance.findByPk(id, {
    include: [{ model: Venue, as: "venue" }],
  });

  if (!performance) {
    throw new Error("Performance not found");
  }

  const oldSeatMap = performance.seatMap || {};
  const oldTotal = performance.totalSeats || 0;
  const oldSeatIds = new Set(Object.keys(oldSeatMap.indexMap || {}));

  const newSeatMap = buildSeatMapFromVenueLayout(performance.venue.layout || {});
  const newTotal = newSeatMap.total || 0;
  const newSeatIds = new Set(Object.keys(newSeatMap.indexMap || {}));

  const added = [...newSeatIds].filter((id) => !oldSeatIds.has(id));
  const removed = [...oldSeatIds].filter((id) => !newSeatIds.has(id));
  const changed = added.length > 0 || removed.length > 0;

  await performance.update({
    seatMap: newSeatMap,
    totalSeats: newTotal,
    availableSeats: Math.max(0, newTotal - (performance.bookedSeats || 0)),
    seatMapVersion: (performance.seatMapVersion || 0) + 1,
  });

  return {
    beforeTotal: oldTotal,
    afterTotal: newTotal,
    addedSeatIds: added,
    removedSeatIds: removed,
    changed,
  };
};

/**
 * @param {string} seatId
 * @param {Object} performance
 * @param {Array} [performance.priceTiers]
 * @param {Array} [performance.pricingZones]
 * @param {Object} [performance.seatMap]
 * @param {Array} [performance.pricingSections]
 * @returns {number}
 * @throws {Error}
 */
export const calculateSeatPrice = (seatId, performance, showtime = null) => {
  const { priceTiers = [], pricingZones = [], seatMap, pricingSections = [] } = performance;

  const normalizedSeatId = seatId.toLowerCase();

  const seat = seatMap?.indexMap?.[normalizedSeatId];
  if (!seat) {
    throw new Error(`Seat ${seatId} not found in seat map`);
  }

  const seatSection = (sections) =>
    sections?.find((section) => section.sectionName === seat.sectionName);
  const showtimePrice = seatSection(showtime?.pricing?.sections)?.basePrice;
  if (showtimePrice != null) {
    return showtimePrice;
  }

  for (const tier of priceTiers) {
    if (tier.seatRefs && Array.isArray(tier.seatRefs)) {
      const normalizedSeatRefs = tier.seatRefs.map(ref => ref.toLowerCase());
      if (normalizedSeatRefs.includes(normalizedSeatId)) {
        return tier.basePrice;
      }
    }
  }

  for (const zone of pricingZones) {
    const sectionMatch = zone.sections && Array.isArray(zone.sections) &&
      zone.sections.includes(seat.sectionName);

    const rowMatch = zone.rows && Array.isArray(zone.rows) &&
      zone.rows.includes(seat.rowLabel);

    let seatRangeMatch = true;
    if (zone.seatRange) {
      const seatNumber = seat.seatNumber;
      if (zone.seatRange.start !== undefined && seatNumber < zone.seatRange.start) {
        seatRangeMatch = false;
      }
      if (zone.seatRange.end !== undefined && seatNumber > zone.seatRange.end) {
        seatRangeMatch = false;
      }
    }

    if (sectionMatch && (!zone.rows || rowMatch) && seatRangeMatch) {
      const tier = priceTiers.find(t => t.tier === zone.tier);
      if (tier) {
        return tier.basePrice;
      }
    }
  }

  const section = seatSection(pricingSections) ??
    pricingSections.find((item) => item.tier && item.tier === seat.tier);
  const sectionPrice = section?.basePrice ?? section?.price;
  if (sectionPrice != null) {
    return sectionPrice;
  }

  return 500;
};

/**
 * @param {Object} file
 * @returns {Promise<string>}
 */
export const uploadPerformanceImage = async (file) => {
  const { validateImage, processPerformanceImage, saveImage } = await import("#utils/imageProcessor.js");
  const path = await import("path");
  const { fileURLToPath } = await import("url");
  const { dirname } = path;

  validateImage(file);

  const processedBuffer = await processPerformanceImage(file.buffer);

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);
  const uploadDir = path.join(__dirname, "../../public/uploads/performances");

  const { filename } = await saveImage(processedBuffer, uploadDir);

  return `/uploads/performances/${filename}`;
};

/**
 * @param {string} imageUrl
 * @returns {Promise<boolean>}
 */
export const deletePerformanceImage = async (imageUrl) => {
  const uploadPrefix = "/uploads/performances/";
  if (typeof imageUrl !== "string" || !imageUrl.startsWith(uploadPrefix)) {
    return false;
  }

  const filename = imageUrl.slice(uploadPrefix.length);
  try {
    const { deleteImage, isGeneratedImageFilename } = await import("#utils/imageProcessor.js");
    if (!isGeneratedImageFilename(filename)) {
      return false;
    }
    const { join } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const directory = fileURLToPath(new URL("../../public/uploads/performances/", import.meta.url));
    return await deleteImage(join(directory, filename));
  } catch {
    logger.error("Failed to delete performance image");
    return false;
  }
};

/**
 * @param {string} performanceId
 * @param {string} showtimeId
 * @param {Array<string>} seatIds
 * @param {string} status
 * @returns {Promise<Object>}
 * @throws {Error}
 */
export const batchUpdateSeatStatus = async (performanceId, showtimeId, seatIds, status) => {
  const performance = await Performance.findByPk(performanceId);

  if (!performance) {
    throw new Error("Performance not found");
  }

  const seatMap = performance.seatMap || {};
  const indexMap = seatMap.indexMap || {};

  const normalizedSeatIds = seatIds.map(id => id.toLowerCase().trim());
  const invalidSeats = [];
  const bookedSeats = [];
  const validSeats = [];

  const bookings = await Booking.findAll({
    where: {
      performanceId,
      showtimeId,
      status: { [Op.in]: ["confirmed", "pending"] },
    },
    attributes: ["seatTickets"],
  });

  const bookedSeatIds = new Set();
  for (const booking of bookings) {
    const seats = booking.seatTickets || [];
    for (const seat of seats) {
      const bookedSeatId = (typeof seat === "string" ? seat : seat.seatId)?.toLowerCase();
      if (bookedSeatId) {
        bookedSeatIds.add(bookedSeatId);
      }
    }
  }

  for (const seatId of normalizedSeatIds) {
    if (!indexMap[seatId]) {
      invalidSeats.push(seatId);
      continue;
    }

    if (bookedSeatIds.has(seatId)) {
      bookedSeats.push(seatId);
    } else {
      validSeats.push(seatId);
    }
  }

  if (invalidSeats.length > 0) {
    throw new Error(`Invalid seat IDs: ${invalidSeats.join(", ")}`);
  }

  if (bookedSeats.length > 0) {
    throw new Error(`Cannot modify booked seats: ${bookedSeats.join(", ")}`);
  }

  const updatedSeatMap = JSON.parse(JSON.stringify(seatMap));

  if (!updatedSeatMap.blockedSeats) {
    updatedSeatMap.blockedSeats = {};
  }

  if (!updatedSeatMap.blockedSeats[showtimeId]) {
    updatedSeatMap.blockedSeats[showtimeId] = [];
  }

  const blockedSeatsForShowtime = new Set(updatedSeatMap.blockedSeats[showtimeId]);

  if (status === "blocked") {
    for (const seatId of validSeats) {
      blockedSeatsForShowtime.add(seatId);
    }
  } else if (status === "available") {
    for (const seatId of validSeats) {
      blockedSeatsForShowtime.delete(seatId);
    }
  }

  updatedSeatMap.blockedSeats[showtimeId] = Array.from(blockedSeatsForShowtime);

  await performance.update({
    seatMap: updatedSeatMap,
    seatMapVersion: (performance.seatMapVersion || 0) + 1,
  });

  await updatePerformanceStatusByAvailability(performanceId);

  const updatedSeats = validSeats.map(seatId => ({
    seatId,
    status,
    updatedAt: new Date().toISOString(),
  }));

  return {
    success: true,
    updated: validSeats.length,
    failed: 0,
    seats: updatedSeats,
  };
};
