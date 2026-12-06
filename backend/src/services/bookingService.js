/**
 * @file bookingService.js
 * @description Booking management service handling seat reservations and ticket operations
 * @author LI Ning 25127563d
 * @author SHEK chinhei 25017482d
 * @dependency sequelize - Database ORM
 * @dependency #models/Booking.js - Booking model
 * @dependency #models/Performance.js - Performance model
 * @dependency #models/User.js - User model
 * @see #controllers/bookingController.js
 */

import { Op } from "sequelize";
import sequelize from "#config/database.js";
import { Booking, BookingPaymentAdjustment, BookingSeatReview, Performance, TicketType, User } from "#models/index.js";
import { NotFoundError, BadRequestError, ConflictError } from "#utils/errors.js";
import { resolveSeatId } from "#utils/seatMapBuilder.js";
import {
  getPerformanceAvailability,
  invalidatePerformanceAvailability,
  calculateSeatPrice,
  updatePerformanceStatusByAvailability,
} from "./performanceService.js";
import { buildWhereClause, applyDateRangeFilter } from "./helpers/filters.js";
import { pageWindow } from "#utils/pagination.js";
import { calculateTotalRevenue, groupByField } from "./helpers/statsHelpers.js";
import {
  applyServerAuthoritativePricing,
  NEW_BOOKING_STATUS,
  NEW_BOOKING_PAYMENT_STATUS,
} from "./helpers/bookingPricing.js";
import {
  claimSeatOccupancies,
  getBookingSeatIds,
  OCCUPYING_BOOKING_STATUSES,
  releaseSeatOccupancies,
} from "./helpers/seatOccupancy.js";

import {
  validateSeatTicketStructure,
  parseSeatId,
  getDisplayLabel,
  transformToSeatTickets
} from "#utils/seatIdHelper.js";
import logger from "#config/logger.js";
import { blockedSeatIds } from "./helpers/performanceInventory.js";

/**
 * @returns {string}
 */
const generateBookingReference = () => {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `BK${timestamp}${random}`;
};

const DEFAULT_TICKET_TYPE = { ticketTypeId: "adult", ticketTypeName: "Adult" };

const assertSeatsAvailable = (seatIds, occupiedSeatIds) => {
  const occupied = new Set(occupiedSeatIds);
  if (seatIds.some((id) => occupied.has(id))) {
    throw new ConflictError("One or more seats are already booked");
  }
};

const verifyUnblockedSeats = (seatIds, performance, showtimeId) => {
  const blocked = new Set(blockedSeatIds(performance, showtimeId));
  if (seatIds.some((id) => blocked.has(id))) {
    throw new BadRequestError("One or more selected seats are unavailable");
  }
};

const resolveRequestedSeats = (seatIds, performance) => {
  const seats = seatIds.map((id) => typeof id === "string" && resolveSeatId(performance.seatMap, id));
  if (seats.some((seat) => !seat) || new Set(seats.map((seat) => seat.fullId)).size !== seats.length) {
    throw new BadRequestError("Select distinct, valid seats for this performance");
  }
  return seats;
};

const getTicketAssignment = (seat, type) => {
  const { fullId } = seat;
  const parsed = parseSeatId(fullId);
  return {
    seatId: fullId,
    seatLabel: seat.label || getDisplayLabel(fullId),
    ticketTypeId: type.ticketTypeId,
    ticketTypeName: type.ticketTypeName,
    section: parsed?.section,
    row: parsed?.row,
  };
};

const priceTickets = async (tickets, performance, showtime, amount, transaction) => {
  const ticketTypes = await TicketType.findAll({
    where: {
      id: [...new Set(tickets.map((ticket) => ticket.ticketTypeId))],
      isActive: true,
    },
    transaction,
  });
  const ticketTypeById = new Map(ticketTypes.map((type) => [type.id, type]));
  return applyServerAuthoritativePricing(tickets, performance, amount, (seatId, currentPerformance, ticket) => {
    const type = ticketTypeById.get(ticket.ticketTypeId);
    if (!type || (type.minGroupSize && type.minGroupSize > tickets.length)) {
      throw new BadRequestError("Ticket type is unavailable for this booking");
    }
    const basePrice = Number(calculateSeatPrice(seatId, currentPerformance, showtime));
    return { basePrice, price: basePrice * Number(type.discount), ticketTypeName: type.name };
  });
};

const BOOKING_CUSTOMER_FIELDS = ["id", "name", "email", "phone"];

const getCustomerSnapshot = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  isGuest: false,
});

/**
 * @param {Object} bookingData
 * @param {string} bookingData.performanceId
 * @param {string} bookingData.showtimeId
 * @param {Array} [bookingData.seats]
 * @param {Array} [bookingData.seatTickets]
 * @param {number} bookingData.amount
 * @param {string} bookingData.paymentMethod
 * @param {string} userId
 * @returns {Promise<Object>}
 * @throws {BadRequestError}
 */
export const createBooking = async (bookingData, userId) => {
  const { performanceId, showtimeId: requestedShowtimeId, seats, seatTickets, amount, paymentMethod } =
    bookingData;
  let showtimeId = requestedShowtimeId || null;

  logger.info("Booking request initiated", {
    performanceId,
    showtimeId,
    seatCount: seatTickets?.length || seats?.length || 0,
    amount,
    paymentMethod,
  });

  logger.debug("Booking payload structure", {
    performanceId,
    showtimeId,
    hasSeatTickets: !!seatTickets,
    hasSeats: !!seats,
    seatTicketsCount: seatTickets?.length || 0,
    seatsCount: seats?.length || 0,
    amount,
    paymentMethod,
  });

  const booking = await sequelize.transaction(async (transaction) => {
    const performance = await Performance.findByPk(performanceId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!performance) {
      throw new NotFoundError("Performance not found");
    }

    const showtimes = performance.showtimes || [];
    if (!showtimeId && showtimes.length === 1) {
      showtimeId = showtimes[0].id;
    }
    const showtime = showtimes.find((entry) => entry.id === showtimeId);
    if (!showtime && (showtimeId || showtimes.length > 0)) {
      throw new BadRequestError("Select a valid showtime for this performance");
    }

    if (!performance.seatMap?.indexMap) {
      logger.error("Performance seat map not initialized", {
        performanceId,
        hasSeatMap: !!performance.seatMap,
        hasIndexMap: !!performance.seatMap?.indexMap,
      });
      throw new BadRequestError("Performance seat map not initialized");
    }

    const user = await User.findByPk(userId, { attributes: BOOKING_CUSTOMER_FIELDS, transaction });
    if (!user) {
      throw new NotFoundError("User not found");
    }

    // Handle both old format (seats) and new format (seatTickets)
    let finalSeatTickets;
    const resolvedSeats = [];

    if (seatTickets && Array.isArray(seatTickets) && seatTickets.length > 0) {
      if (!validateSeatTicketStructure(seatTickets, { allowMissingPrice: true })) {
        throw new BadRequestError("Invalid seatTickets structure");
      }

      // Resolve seats and calculate prices using pricing calculator
      finalSeatTickets = [];
      for (const seatTicket of seatTickets) {
        const resolved = resolveSeatId(performance.seatMap, seatTicket.seatId);
        if (!resolved) {
          throw new BadRequestError("Seat not found in performance seat map");
        }
        resolvedSeats.push(resolved);

        finalSeatTickets.push({
          ...getTicketAssignment(resolved, seatTicket),
          price: seatTicket.price,
        });
      }
    } else if (seats && Array.isArray(seats) && seats.length > 0) {
      const seatIds = seats.map((seat) => typeof seat === "string" ? seat : seat?.seatId || seat?.fullId);
      resolvedSeats.push(...resolveRequestedSeats(seatIds, performance));

      finalSeatTickets = resolvedSeats.map((seat) => getTicketAssignment(seat, DEFAULT_TICKET_TYPE));

      logger.debug("Seats transformation successful", {
        performanceId,
        showtimeId,
        finalSeatTicketsCount: finalSeatTickets.length,
      });
    } else {
      logger.error("Neither seats nor seatTickets provided", {
        performanceId,
        showtimeId,
        hasSeats: !!seats,
        hasSeatTickets: !!seatTickets,
      });
      throw new BadRequestError("Either seats or seatTickets must be provided");
    }

    verifyUnblockedSeats(finalSeatTickets.map((ticket) => ticket.seatId), performance, showtimeId);
    const priced = await priceTickets(finalSeatTickets, performance, showtime, amount, transaction);
    finalSeatTickets = priced.seatTickets;
    const totalAmount = priced.totalAmount;

    if (!validateSeatTicketStructure(finalSeatTickets)) {
      logger.error("Failed to build valid seatTickets structure", {
        performanceId,
        showtimeId,
      });
      throw new BadRequestError("Failed to build valid seatTickets structure");
    }

    logger.debug("Calculated booking total from server prices", {
      performanceId,
      showtimeId,
      calculatedTotal: totalAmount,
      providedAmount: amount,
      seatTicketsCount: finalSeatTickets.length,
    });

    const availability = await getPerformanceAvailability(performanceId, showtimeId, { transaction });

    logger.debug("Checking seat availability", {
      performanceId,
      showtimeId,
      requestedSeats: finalSeatTickets.length,
      availableSeats: availability.availableSeats,
      totalSeats: availability.totalSeats,
      bookedSeats: availability.bookedSeats,
    });

    if (availability.availableSeats < finalSeatTickets.length) {
      logger.error("Not enough seats available", {
        performanceId,
        showtimeId,
        requestedSeats: finalSeatTickets.length,
        availableSeats: availability.availableSeats,
      });
      throw new BadRequestError("Not enough seats available");
    }

    const seatIds = finalSeatTickets.map(ticket => ticket.seatId);
    assertSeatsAvailable(seatIds, availability.occupiedSeatIds);

    logger.debug("All validation checks passed, creating booking", {
      performanceId,
      showtimeId,
      seatCount: finalSeatTickets.length,
      totalAmount,
    });

    const created = await Booking.create({
      bookingReference: generateBookingReference(),
      userId,
      userName: user.name,
      userEmail: user.email,
      performanceId,
      performanceTitle: performance.title,
      venueId: performance.venueId,
      venueName: performance.venueName,
      showtimeId,
      showtime: showtimeId
        ? performance.showtimes?.find((st) => st.id === showtimeId)?.dateTime
        : performance.date,
      seats: resolvedSeats,
      seatTickets: finalSeatTickets,
      seatCount: finalSeatTickets.length,
      amount: totalAmount,
      totalAmount: totalAmount,
      bookingDate: new Date(),
      status: NEW_BOOKING_STATUS,
      paymentMethod,
      paymentStatus: NEW_BOOKING_PAYMENT_STATUS,
      customerInfo: getCustomerSnapshot(user),
    }, { transaction });

    await claimSeatOccupancies({
      performanceId,
      showtimeId,
      seatIds,
      bookingId: created.id,
      transaction,
    });

    logger.info("Booking created successfully", {
      bookingId: created.id,
      bookingReference: created.bookingReference,
      performanceId,
      showtimeId,
      seatCount: finalSeatTickets.length,
      totalAmount,
      paymentMethod,
    });

    await updatePerformanceStatusByAvailability(performanceId, { transaction });

    logger.debug("Performance availability updated after booking", {
      bookingId: created.id,
      performanceId,
    });

    return created;
  });

  invalidatePerformanceAvailability(performanceId);
  return booking;
};

/**
 * @param {Object} [filters={}]
 * @param {string} [filters.status]
 * @param {string} [filters.dateFrom]
 * @param {string} [filters.dateTo]
 * @param {string} [filters.performanceId]
 * @param {string|null} [userId=null]
 * @param {boolean} [isAdmin=false]
 * @returns {Promise<{bookings: Array, total: number, page: number, limit: number}>}
 */
export const getAllBookings = async (filters = {}, userId = null, isAdmin = false) => {
  const where = buildWhereClause(filters, {
    statusField: "status",
    dateField: "bookingDate",
    additionalFilters: (f) => {
      const additional = {};
      if (!isAdmin) {
        additional.userId = userId;
      }
      if (f.performanceId) {
        additional.performanceId = f.performanceId;
      }
      return additional;
    },
  });

  const page = pageWindow(filters);
  const bookingQuery = {
    where,
    ...(isAdmin && {
      attributes: {
        include: [
          [sequelize.literal('EXISTS (SELECT 1 FROM booking_seat_reviews r WHERE r."bookingId" = "Booking"."id" AND r."resolvedAt" IS NULL)'), "hasOpenSeatReview"],
          [sequelize.literal('EXISTS (SELECT 1 FROM booking_payment_adjustments a WHERE a."bookingId" = "Booking"."id" AND a."resolvedAt" IS NULL)'), "hasOpenPaymentAdjustment"],
        ],
      },
    }),
    include: [
      {
        model: Performance,
        as: "performance",
        attributes: ["id", "title", "date", "venueName"],
      },
      {
        model: User,
        as: "user",
        attributes: ["id", "name", "email"],
      },
    ],
    order: [["bookingDate", "DESC"], ["id", "DESC"]],
    ...(page && { limit: page.limit, offset: page.offset, distinct: true }),
  };
  const found = page ? await Booking.findAndCountAll(bookingQuery) : null;
  const bookings = found ? found.rows : await Booking.findAll(bookingQuery);

  const processedBookings = bookings.map(booking => {
    const bookingData = booking.toJSON();

    if ((!bookingData.seatTickets || bookingData.seatTickets.length === 0) &&
      bookingData.seats && Array.isArray(bookingData.seats) && bookingData.seats.length > 0) {
      try {
        bookingData.seatTickets = transformToSeatTickets(bookingData.seats, bookingData.totalAmount);
      } catch (error) {
        console.error(`Failed to transform seats for booking ${bookingData.id}:`, error.message);
      }
    }

    return bookingData;
  });

  return {
    bookings: processedBookings,
    total: found ? found.count : processedBookings.length,
    page: page?.page ?? 1,
    limit: page?.limit ?? processedBookings.length,
  };
};

/**
 * @param {string} id
 * @param {string|null} [userId=null]
 * @param {boolean} [isAdmin=false]
 * @returns {Promise<Object>}
 * @throws {NotFoundError}
 */
export const getBookingById = async (id, userId = null, isAdmin = false) => {
  const where = { id };

  if (!isAdmin) {
    where.userId = userId;
  }

  const booking = await Booking.findOne({
    where,
    include: [
      {
        model: Performance,
        as: "performance",
      },
      {
        model: User,
        as: "user",
        attributes: ["id", "name", "email", "phone"],
      },
    ],
  });

  if (!booking) {
    throw new NotFoundError("Booking not found");
  }

  const bookingData = booking.toJSON();

  if ((!bookingData.seatTickets || bookingData.seatTickets.length === 0) &&
    bookingData.seats && Array.isArray(bookingData.seats) && bookingData.seats.length > 0) {
    try {
      bookingData.seatTickets = transformToSeatTickets(bookingData.seats, bookingData.totalAmount);
    } catch (error) {
      console.error(`Failed to transform seats for booking ${bookingData.id}:`, error.message);
    }
  }

  return bookingData;
};

/**
 * @param {string} id
 * @param {Object} updates
 * @param {string} [updates.status]
 * @param {string|null} [userId=null]
 * @param {boolean} [isAdmin=false]
 * @returns {Promise<Object>}
 * @throws {NotFoundError|BadRequestError}
 */
export const updateBooking = async (id, updates, userId = null, isAdmin = false) => {
  const where = isAdmin ? { id } : { id, userId };
  if (!isAdmin && (updates.seats !== undefined || updates.status === "confirmed")) {
    throw new BadRequestError("Only admin can change seats or confirm bookings");
  }

  const { booking, refreshAvailability } = await sequelize.transaction(async (transaction) => {
    let performance;
    if (updates.status !== undefined || updates.seats !== undefined) {
      const target = await Booking.findOne({ where, attributes: ["performanceId"], transaction });
      if (!target) {
        throw new NotFoundError("Booking not found");
      }
      performance = await Performance.findByPk(target.performanceId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
    }
    const current = await Booking.findOne({ where, transaction, lock: transaction.LOCK.UPDATE });
    if (!current) {
      throw new NotFoundError("Booking not found");
    }
    if (current.status === "cancelled") {
      throw new BadRequestError("Cannot update cancelled booking");
    }

    const { status, paymentStatus, notes, seats: requestedSeats } = updates;
    const changes = Object.fromEntries(Object.entries({ status, paymentStatus, notes })
      .filter(([, value]) => value !== undefined));
    if (updates.userId && updates.userId !== current.userId) {
      const user = await User.findByPk(updates.userId, { attributes: BOOKING_CUSTOMER_FIELDS, transaction });
      if (!user) {
        throw new NotFoundError("User not found");
      }
      Object.assign(changes, {
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        customerInfo: getCustomerSnapshot(user),
      });
    }
    const wasOccupying = OCCUPYING_BOOKING_STATUSES.includes(current.status);
    const willOccupy = OCCUPYING_BOOKING_STATUSES.includes(status ?? current.status);
    const currentSeatIds = new Set(getBookingSeatIds(current).map((id) =>
      resolveSeatId(performance?.seatMap, id)?.fullId || id
    ));
    const seats = requestedSeats ? resolveRequestedSeats(requestedSeats, performance) : null;
    const openReview = seats && await BookingSeatReview.findOne({
      where: { bookingId: current.id, resolvedAt: null },
      attributes: ["id"],
      transaction,
    });
    const seatsChanged = seats && (
      openReview || seats.length !== currentSeatIds.size || seats.some((seat) => !currentSeatIds.has(seat.fullId))
    );
    const refreshAvailability = Boolean(seatsChanged || wasOccupying !== willOccupy || status === "cancelled");
    let seatIds = [...currentSeatIds];

    if (seatsChanged) {
      if (!willOccupy) {
        throw new BadRequestError("Seat changes require a pending or confirmed booking");
      }
      seatIds = seats.map((seat) => seat.fullId);
      const assignedIds = new Set(seatIds);
      const bySeat = new Map();
      const legacySeats = Array.isArray(current.seats) ? current.seats : [];
      for (const ticket of [...legacySeats, ...(current.seatTickets || [])]) {
        if (!ticket?.ticketTypeId) {
          continue;
        }
        const id = ticket.fullId || ticket.seatId || ticket.id;
        const seatId = typeof id === "string" && resolveSeatId(performance.seatMap, id)?.fullId;
        if (seatId) {
          bySeat.set(seatId, ticket);
        }
      }
      const movable = [...bySeat].filter(([id]) => !assignedIds.has(id)).map(([, ticket]) => ticket);
      let movableIndex = 0;
      const tickets = seats.map((seat) =>
        getTicketAssignment(seat, bySeat.get(seat.fullId) || movable[movableIndex++] || DEFAULT_TICKET_TYPE)
      );
      const showtime = performance.showtimes?.find((entry) => entry.id === current.showtimeId);
      const priced = await priceTickets(tickets, performance, showtime, undefined, transaction);
      Object.assign(changes, {
        seats,
        seatTickets: priced.seatTickets,
        seatCount: seats.length,
        amount: priced.totalAmount,
        totalAmount: priced.totalAmount,
      });
      if (Number(current.totalAmount) !== priced.totalAmount) {
        await BookingPaymentAdjustment.create({
          bookingId: current.id,
          previousTotal: current.totalAmount,
          newTotal: priced.totalAmount,
        }, { transaction });
      }
    }

    if (refreshAvailability) {
      await releaseSeatOccupancies({ bookingId: current.id, transaction });
      if (willOccupy) {
        seatIds = resolveRequestedSeats(seatIds, performance).map((seat) => seat.fullId);
        if (!seatIds.length) {
          throw new BadRequestError("Booking has no assigned seats");
        }
        verifyUnblockedSeats(seatIds, performance, current.showtimeId);
        const availability = await getPerformanceAvailability(current.performanceId, current.showtimeId, {
          transaction,
          excludeBookingId: current.id,
        });
        assertSeatsAvailable(seatIds, availability.occupiedSeatIds);
        await claimSeatOccupancies({
          performanceId: current.performanceId,
          showtimeId: current.showtimeId,
          seatIds,
          bookingId: current.id,
          transaction,
        });
      }
    }

    await current.update(changes, { transaction });
    if (seatsChanged || status === "cancelled") {
      await BookingSeatReview.update({ resolvedAt: new Date() }, {
        where: { bookingId: current.id, resolvedAt: null },
        transaction,
      });
    }
    if (refreshAvailability) {
      await updatePerformanceStatusByAvailability(current.performanceId, { transaction });
    }
    return { booking: current, refreshAvailability };
  });

  if (refreshAvailability) {
    invalidatePerformanceAvailability(booking.performanceId);
  }
  return booking;
};

export const getBookingWorkflows = async (bookingId) => {
  if (!await Booking.findByPk(bookingId, { attributes: ["id"] })) {
    throw new NotFoundError("Booking not found");
  }
  const where = { bookingId };
  const order = [["id", "ASC"]];
  const [paymentAdjustments, seatReviews] = await Promise.all([
    BookingPaymentAdjustment.findAll({ where, order }),
    BookingSeatReview.findAll({ where, order }),
  ]);
  return { paymentAdjustments, seatReviews };
};

export const reconcileBookingAdjustment = async (bookingId, adjustmentId, adminId) => {
  const [changed, adjustments] = await BookingPaymentAdjustment.update({
    resolvedAt: new Date(),
    resolvedBy: adminId,
  }, {
    where: { bookingId, id: adjustmentId, resolvedAt: null },
    returning: true,
  });
  if (changed) {
    return adjustments[0];
  }
  const adjustment = await BookingPaymentAdjustment.findOne({ where: { bookingId, id: adjustmentId } });
  if (!adjustment) {
    throw new NotFoundError("Payment adjustment not found");
  }
  return adjustment;
};

/**
 * @param {string} id
 * @param {string|null} [userId=null]
 * @param {boolean} [isAdmin=false]
 * @returns {Promise<Object>}
 */
export const cancelBooking = async (id, userId = null, isAdmin = false) =>
  updateBooking(
    id,
    { status: "cancelled" },
    userId,
    isAdmin
  );

/**
 * @param {string} id
 * @returns {Promise<Object>}
 * @throws {Error}
 */
export const confirmBooking = async (id) => {
  return updateBooking(id, { status: "confirmed", paymentStatus: "paid" }, null, true);
};

/**
 * @param {Object} [filters={}]
 * @param {string} [filters.dateFrom]
 * @param {string} [filters.dateTo]
 * @returns {Promise<Object>}
 */
export const getBookingStats = async (filters = {}) => {
  const where = {};
  applyDateRangeFilter(where, "bookingDate", filters.dateFrom, filters.dateTo);

  const totalBookings = await Booking.count({ where });

  const bookingsByStatus = await groupByField(Booking, where, "status");

  const totalRevenue = await calculateTotalRevenue(Booking, where);

  return {
    totalBookings,
    bookingsByStatus,
    totalRevenue,
  };
};

/**
 * @param {string} ticketTypeId
 * @param {Object} [filters={}]
 * @param {string} [filters.status]
 * @param {string} [filters.dateFrom]
 * @param {string} [filters.dateTo]
 * @param {string} [filters.performanceId]
 * @returns {Promise<Array>}
 * @throws {BadRequestError}
 */
export const getBookingsByTicketType = async (ticketTypeId, filters = {}) => {
  if (!ticketTypeId || typeof ticketTypeId !== 'string') {
    throw new BadRequestError('ticketTypeId is required and must be a string');
  }

  const where = buildWhereClause(filters, {
    statusField: "status",
    dateField: "bookingDate",
    additionalFilters: (f) => {
      const additional = {};
      if (f.performanceId) {
        additional.performanceId = f.performanceId;
      }
      return additional;
    },
  });

  where.seatTickets = { [Op.contains]: [{ ticketTypeId }] };

  const bookings = await Booking.findAll({
    where,
    include: [
      {
        model: Performance,
        as: "performance",
        attributes: ["id", "title", "date", "venueName"],
      },
      {
        model: User,
        as: "user",
        attributes: ["id", "name", "email"],
      },
    ],
    order: [["bookingDate", "DESC"]],
  });

  return bookings.map(booking => booking.toJSON());
};

/**
 * @param {Object} [filters={}]
 * @param {string} [filters.status]
 * @param {string} [filters.dateFrom]
 * @param {string} [filters.dateTo]
 * @param {string} [filters.performanceId]
 * @returns {Promise<Object>}
 */
export const getTicketTypeDistribution = async (filters = {}) => {
  const where = buildWhereClause(filters, {
    statusField: "status",
    dateField: "bookingDate",
    additionalFilters: (f) => {
      const additional = {};
      if (f.performanceId) {
        additional.performanceId = f.performanceId;
      }
      return additional;
    },
  });

  const bookings = await Booking.findAll({
    where,
    attributes: ["id", "seatTickets", "totalAmount"],
  });

  const distribution = new Map();
  let totalTickets = 0;
  let totalRevenue = 0;

  for (const booking of bookings) {
    const bookingData = booking.toJSON();

    let seatTickets = bookingData.seatTickets;

    if ((!seatTickets || seatTickets.length === 0) &&
      bookingData.seats && Array.isArray(bookingData.seats) && bookingData.seats.length > 0) {
      try {
        seatTickets = transformToSeatTickets(bookingData.seats, bookingData.totalAmount);
      } catch (error) {
        console.error(`Failed to transform seats for booking ${bookingData.id}:`, error.message);
        continue;
      }
    }

    if (seatTickets && Array.isArray(seatTickets)) {
      for (const seatTicket of seatTickets) {
        const ticketTypeId = seatTicket.ticketTypeId;
        const ticketTypeName = seatTicket.ticketTypeName || ticketTypeId;
        const price = seatTicket.price || 0;

        if (!distribution.has(ticketTypeId)) {
          distribution.set(ticketTypeId, {
            ticketTypeId,
            ticketTypeName,
            count: 0,
            revenue: 0,
          });
        }

        const entry = distribution.get(ticketTypeId);
        entry.count += 1;
        entry.revenue += price;

        totalTickets += 1;
        totalRevenue += price;
      }
    }
  }

  const byTicketType = {};
  for (const [ticketTypeId, data] of distribution.entries()) {
    byTicketType[ticketTypeId] = {
      ticketTypeId: data.ticketTypeId,
      ticketTypeName: data.ticketTypeName,
      count: data.count,
      revenue: parseFloat(data.revenue.toFixed(2)),
      percentage: totalTickets > 0 ? parseFloat(((data.count / totalTickets) * 100).toFixed(2)) : 0,
      revenuePercentage: totalRevenue > 0 ? parseFloat(((data.revenue / totalRevenue) * 100).toFixed(2)) : 0,
    };
  }

  return {
    byTicketType,
    totalTickets,
    totalRevenue: parseFloat(totalRevenue.toFixed(2)),
  };
};
