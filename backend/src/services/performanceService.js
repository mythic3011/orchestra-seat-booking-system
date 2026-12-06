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
  excludedSeatReviews,
} from "./helpers/occupiedSeats.js";
import { buildSeatMapFromVenueLayout } from "#utils/seatMapBuilder.js";
import { buildWhereClause } from "./helpers/filters.js";
import { pageWindow } from "#utils/pagination.js";
import { findEntityOrThrow } from "./helpers/entityHelpers.js";
import { buildPricingSectionsFromVenue } from "./helpers/pricingSectionBuilder.js";
import logger from "#config/logger.js";
import sequelize from "#config/database.js";
import { BadRequestError, ConflictError } from "#utils/errors.js";
import { prepareSeatMapReplacement, assertShowtimeClaimsRetained } from "./helpers/performanceSeatMap.js";
import {
  performanceInventory, inventoryForShowtime, inventoryCounts, withPerformanceInventory,
} from "./helpers/performanceInventory.js";

const availabilityCache = new Map();
const CACHE_TTL = 30000;
let availabilityGeneration = 0;

const MAX_AVAILABILITY_CACHE_SIZE = 500;

const loadInventorySources = async (performanceIds, { transaction, excludeBookingId } = {}) => {
  if (!performanceIds.length) { return { bookings: [], occupancyRows: [] }; }
  const where = { performanceId: { [Op.in]: performanceIds } };
  const bookings = await Booking.findAll({
    where: { ...where, status: { [Op.in]: OCCUPYING_BOOKING_STATUSES },
      ...(excludeBookingId !== undefined && { id: { [Op.ne]: excludeBookingId } }) },
    attributes: ["performanceId", "showtimeId", "seats", "seatTickets"],
    include: [excludedSeatReviews], transaction,
  });
  const occupancyRows = await SeatOccupancy.findAll({
    where: { ...where,
      ...(excludeBookingId !== undefined && { bookingId: { [Op.ne]: excludeBookingId } }) },
    attributes: ["performanceId", "showtimeKey", "seatId"], transaction,
  });
  return { bookings, occupancyRows };
};

const loadPerformanceInventory = async (performance, options) => {
  const { bookings, occupancyRows } = await loadInventorySources([performance.id], options);
  return performanceInventory(performance, bookings, occupancyRows);
};

const groupByPerformance = (items) => {
  const groups = new Map();
  for (const item of items) {
    const key = String(item.performanceId);
    if (!groups.has(key)) { groups.set(key, []); }
    groups.get(key).push(item);
  }
  return groups;
};

const enrichPerformances = async (performances) => {
  const sources = await loadInventorySources(performances.map((item) => item.id));
  const bookings = groupByPerformance(sources.bookings);
  const rows = groupByPerformance(sources.occupancyRows);
  return performances.map((item) => withPerformanceInventory(
    item.toJSON(), bookings.get(String(item.id)) || [], rows.get(String(item.id)) || [],
  ));
};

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

    const inventory = await loadPerformanceInventory(performance, { transaction });
    const { totalSeats, bookedSeats, blockedSeats, availableSeats } = inventory;
    const everyShowtimeFull = availableSeats === 0;

    let newStatus = performance.status;
    const currentStatus = performance.status;

    if (currentStatus === "on_sale" || currentStatus === "sold_out") {
      if (everyShowtimeFull) {
        newStatus = "sold_out";
      } else if (currentStatus === "sold_out") {
        newStatus = "on_sale";
      }
    }

    await performance.update({ ...inventoryCounts(inventory), status: newStatus }, { transaction });
    if (newStatus !== currentStatus) {
      logger.info("Performance status auto-updated", {
        performanceId: performance.id, oldStatus: currentStatus, newStatus,
        totalSeats, bookedSeats, blockedSeats, availableSeats,
      });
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

  const performancesWithAvailability = await enrichPerformances(performances);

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

  return enrichPerformances(performances);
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

  return (await enrichPerformances([performance]))[0];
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

  return sequelize.transaction(async (transaction) => {
    // Take the venue lock before creating/locking a performance, matching layout propagation.
    const venue = await Venue.findByPk(performanceData.venueId, { transaction, lock: transaction.LOCK.SHARE });
    if (!venue) {throw new Error("Venue not found");}

    const seatMap = buildSeatMapFromVenueLayout(venue.layout || {});
    const initialInventory = performanceInventory({ ...performanceData, seatMap });
    const total = initialInventory.totalSeats;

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
      availableSeats: initialInventory.availableSeats,
      bookedSeats: 0,
      seatMapVersion: 1,
    }, { transaction });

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
      await performance.update({ showtimes: showtimesWithIds }, { transaction });
    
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

    return withPerformanceInventory(performance.toJSON());
  });
};

/**
 * @param {string} id
 * @param {Object} updates
 * @param {string} [updates.image]
 * @param {string} [updates.venueId]
 * @returns {Promise<Object>}
 * @throws {Error}
 */
const PERFORMANCE_FIELDS = [
  "title", "composer", "description", "venueId", "date", "duration", "image",
  "category", "subcategory", "status", "orchestra", "conductor", "soloists",
  "program", "showtimes", "pricingSections", "tags", "ageRestriction",
  "dresscode", "priceTiers", "pricingZones",
];

export const updatePerformance = async (id, updates) => {
  let removedImage;
  const result = await sequelize.transaction(async (transaction) => {
    const reference = await Performance.findByPk(id, { transaction });
    if (!reference) {throw new Error("Performance not found");}
    const venue = await Venue.findByPk(updates.venueId ?? reference.venueId,
      { transaction, lock: transaction.LOCK.SHARE });
    if (!venue) {throw new Error("Venue not found");}
    const performance = await Performance.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!performance) {throw new Error("Performance not found");}
    if (updates.venueId === undefined && performance.venueId !== reference.venueId) {
      throw new ConflictError("Performance venue changed; reload and retry");
    }
    const safeUpdates = {};
    for (const field of PERFORMANCE_FIELDS) {
      if (updates[field] !== undefined) {safeUpdates[field] = updates[field];}
    }
    const preservedFields = preserveTimeFields(safeUpdates, performance);
    const sources = await loadInventorySources([performance.id], { transaction });
    if (safeUpdates.showtimes !== undefined) {
      if (!Array.isArray(safeUpdates.showtimes)) {throw new BadRequestError("Showtimes must be an array");}
      const generated = generateShowtimeIds(safeUpdates.showtimes, performance.id);
      safeUpdates.showtimes = safeUpdates.showtimes.map((showtime, index) => ({
        ...showtime, id: showtime.id ?? generated[index].id,
      }));
      assertShowtimeClaimsRetained(performance, safeUpdates.showtimes, sources.bookings, sources.occupancyRows);
    }

    removedImage = (safeUpdates.image === null || safeUpdates.image === "") &&
      performance.image?.startsWith("/uploads/") ? performance.image : null;
    if (safeUpdates.image === null || safeUpdates.image === "") {safeUpdates.image = null;}

    if (safeUpdates.venueId && String(safeUpdates.venueId) !== String(performance.venueId)) {
      if (sources.bookings.length || sources.occupancyRows.length || Object.values(performance.seatMap?.blockedSeats || {}).some((ids) => ids.length)) {
        throw new ConflictError("Cannot change venue while seat claims or blocked seats exist");
      }
      safeUpdates.venueName = venue.name;
      safeUpdates.seatMap = buildSeatMapFromVenueLayout(venue.layout || {});
      safeUpdates.seatMapVersion = (performance.seatMapVersion || 0) + 1;
    }
    const projected = { ...performance.toJSON(), ...safeUpdates };
    const inventory = performanceInventory(projected, sources.bookings, sources.occupancyRows);
    Object.assign(safeUpdates, inventoryCounts(inventory));
    await performance.update(safeUpdates, { transaction });
    if (preservedFields.length) {logger.info("Time fields preserved during update", { performanceId: id, preservedFields });}
    return withPerformanceInventory(performance.toJSON(), sources.bookings, sources.occupancyRows);
  });
  invalidatePerformanceAvailability(id);
  if (removedImage) {await deletePerformanceImage(removedImage);}
  return result;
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
    const existingById = new Map(existingShowtimes.map((showtime) => [showtime.id, showtime]));

    updates.showtimes = updates.showtimes.map((showtime, index) => {
      const existingShowtime = existingById.get(showtime.id) || existingShowtimes[index];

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
  const generation = availabilityGeneration;
  const cacheKey = `${id}-${JSON.stringify(showtimeId === null || showtimeId === undefined ? null : String(showtimeId))}`;
  const useCache = !transaction && excludeBookingId === undefined;
  const cached = useCache ? availabilityCache.get(cacheKey) : null;

  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return globalThis.structuredClone(cached.data);
  }
  if (cached) {
    availabilityCache.delete(cacheKey);
  }

  const performance = await Performance.findByPk(id, { transaction });

  if (!performance) {
    throw new Error("Performance not found");
  }

  const inventory = await loadPerformanceInventory(performance, { transaction, excludeBookingId });
  const result = inventoryForShowtime(inventory, showtimeId);

  if (useCache && generation === availabilityGeneration) {
    if (availabilityCache.size >= MAX_AVAILABILITY_CACHE_SIZE) {
      availabilityCache.delete(availabilityCache.keys().next().value);
    }
    availabilityCache.set(cacheKey, {
      data: globalThis.structuredClone(result),
      timestamp: Date.now(),
    });
  }

  return result;
};

export const invalidatePerformanceAvailability = (performanceId) => {
  // A read begun before this mutation must not repopulate the cache afterward.
  availabilityGeneration++;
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
      ...inventoryCounts(availability),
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
  const result = await sequelize.transaction(async (transaction) => {
    const reference = await Performance.findByPk(id, { transaction });
    if (!reference) {throw new Error("Performance not found");}
    const venue = await Venue.findByPk(reference.venueId, { transaction, lock: transaction.LOCK.SHARE });
    if (!venue) {throw new Error("Venue not found");}
    const performance = await Performance.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!performance) {throw new Error("Performance not found");}
    if (performance.venueId !== reference.venueId) {
      throw new ConflictError("Performance venue changed; reload and retry");
    }
    const sources = await loadInventorySources([performance.id], { transaction });
    const oldInventory = performanceInventory(performance, sources.bookings, sources.occupancyRows);
    const oldSeatIds = new Set(Object.keys(performance.seatMap?.indexMap || {}));
    const newSeatMap = prepareSeatMapReplacement(performance,
      buildSeatMapFromVenueLayout(venue.layout || {}), sources.bookings, sources.occupancyRows);
    const inventory = performanceInventory({ ...performance.toJSON(), seatMap: newSeatMap }, sources.bookings, sources.occupancyRows);
    const newSeatIds = new Set(Object.keys(newSeatMap.indexMap || {}));
    const added = [...newSeatIds].filter((seatId) => !oldSeatIds.has(seatId));
    const removed = [...oldSeatIds].filter((seatId) => !newSeatIds.has(seatId));
    await performance.update({ seatMap: newSeatMap, ...inventoryCounts(inventory),
      seatMapVersion: (performance.seatMapVersion || 0) + 1 }, { transaction });
    return { beforeTotal: oldInventory.totalSeats, afterTotal: inventory.totalSeats,
      addedSeatIds: added, removedSeatIds: removed, changed: !!(added.length || removed.length) };
  });
  invalidatePerformanceAvailability(id);
  return result;
};

// Called by the Venue model hook in the same transaction as its layout edit.
export const propagateVenueLayout = async (venue, transaction) => {
  if (!transaction) {throw new Error("Venue layout updates require a transaction");}
  const performances = await Performance.findAll({ where: { venueId: venue.id }, order: [["id", "ASC"]],
    transaction, lock: transaction.LOCK.UPDATE });
  const sources = await loadInventorySources(performances.map((item) => item.id), { transaction });
  const bookings = groupByPerformance(sources.bookings);
  const rows = groupByPerformance(sources.occupancyRows);
  const template = buildSeatMapFromVenueLayout(venue.layout || {});
  for (const performance of performances) {
    const claims = bookings.get(String(performance.id)) || [];
    const occupancyRows = rows.get(String(performance.id)) || [];
    const seatMap = prepareSeatMapReplacement(performance, template, claims, occupancyRows);
    const inventory = performanceInventory({ ...performance.toJSON(), seatMap }, claims, occupancyRows);
    await performance.update({ seatMap, ...inventoryCounts(inventory),
      seatMapVersion: (performance.seatMapVersion || 0) + 1 }, { transaction });
  }
  transaction.afterCommit(() => {
    for (const performance of performances) {invalidatePerformanceAvailability(performance.id);}
  });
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
  if (status !== "blocked" && status !== "available") {
    throw new BadRequestError("Seat status must be blocked or available");
  }

  const result = await sequelize.transaction(async (transaction) => {
  const performance = await Performance.findByPk(performanceId, {
    transaction,
    lock: transaction.LOCK.UPDATE,
  });

  if (!performance) {
    throw new Error("Performance not found");
  }

  const seatMap = performance.seatMap || {};
  const indexMap = seatMap.indexMap || {};

  if (!Array.isArray(seatIds) || !seatIds.length ||
      seatIds.some((id) => typeof id !== "string" || !id.trim())) {
    throw new BadRequestError("Invalid seat IDs: expected a non-empty array of seat IDs");
  }
  const normalizedSeatIds = [...new Set(seatIds.map((id) => id.toLowerCase().trim()))];
  const invalidSeats = [];
  const bookedSeats = [];
  const validSeats = [];

  const inventory = await loadPerformanceInventory(performance, { transaction });
  // An unscoped block applies to every showtime, so check every claim.
  const scopedInventory = inventoryForShowtime(inventory, showtimeId);
  const bookedSeatIds = new Set(scopedInventory.occupiedSeatIds);
  const showtimeKey = normalizeShowtimeKey(showtimeId);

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

  const updatedSeatMap = globalThis.structuredClone(seatMap);

  if (!updatedSeatMap.blockedSeats) {
    updatedSeatMap.blockedSeats = {};
  }

  if (!updatedSeatMap.blockedSeats[showtimeKey]) {
    updatedSeatMap.blockedSeats[showtimeKey] = [];
  }

  const blockedSeatsForShowtime = new Set(updatedSeatMap.blockedSeats[showtimeKey]);

  if (status === "blocked") {
    for (const seatId of validSeats) {
      blockedSeatsForShowtime.add(seatId);
    }
  } else if (status === "available") {
    for (const seatId of validSeats) {
      blockedSeatsForShowtime.delete(seatId);
    }
  }

  updatedSeatMap.blockedSeats[showtimeKey] = Array.from(blockedSeatsForShowtime);

  await performance.update({
    seatMap: updatedSeatMap,
    seatMapVersion: (performance.seatMapVersion || 0) + 1,
  }, { transaction });

  await updatePerformanceStatusByAvailability(performanceId, { transaction });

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
  });
  invalidatePerformanceAvailability(performanceId);
  return result;
};
