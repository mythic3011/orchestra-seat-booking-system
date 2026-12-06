/**
 * @file bookingController.js
 * @description Booking management controller handling booking creation, retrieval, updates, and cancellations
 * @author LI Ning 25127563d
 * @author SHEK chinhei 25017482d
 * @dependency #services/bookingService.js
 * @dependency #middleware/asyncHandler.js
 * @dependency #utils/response.js
 */

import * as bookingService from "#services/bookingService.js";
import { USER_ROLES } from "#config/constants.js";
import { asyncHandler } from "#middleware/asyncHandler.js";
import { successResponse } from "#utils/response.js";
import { BadRequestError, ForbiddenError } from "#utils/errors.js";

const getBookingActor = ({ userId, userRole }) => ({
  userId,
  isAdmin: userRole === USER_ROLES.ADMIN,
});

const ADMIN_BOOKING_UPDATE_FIELDS = new Set(["notes", "status", "paymentStatus", "userId", "seats"]);

/**
 * @param {Object} req
 * @param {Object} res
 * @returns {Promise<Object>}
 */
export const createBooking = asyncHandler(async (req, res) => {
  const booking = await bookingService.createBooking(req.body, req.session.userId);
  return successResponse(res, { booking }, "Booking created successfully", 201);
});

/**
 * @param {Object} req
 * @param {Object} res
 * @returns {Promise<Object>}
 */
export const getAllBookings = asyncHandler(async (req, res) => {
  const filters = {
    status: req.query.status,
    performanceId: req.query.performanceId,
    dateFrom: req.query.dateFrom,
    dateTo: req.query.dateTo,
    page: req.query.page,
    limit: req.query.limit,
  };

  const { isAdmin, userId } = getBookingActor(req.session);

  const result = await bookingService.getAllBookings(filters, userId, isAdmin);

  return successResponse(res, {
    bookings: result.bookings,
    count: result.total,
    page: result.page,
    limit: result.limit,
  });
});

/**
 * @param {Object} req
 * @param {Object} res
 * @param {Function} next
 * @returns {Promise<void>}
 */
export const getBookingById = async (req, res, next) => {
  try {
    const { isAdmin, userId } = getBookingActor(req.session);

    const booking = await bookingService.getBookingById(req.params.id, userId, isAdmin);

    res.json({
      success: true,
      data: { booking },
    });
  } catch (error) {
    if (error.message === "Booking not found") {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

/**
 * @param {Object} req
 * @param {Object} res
 * @param {Function} next
 * @returns {Promise<void>}
 */
export const updateBooking = async (req, res, next) => {
  try {
    const { isAdmin, userId } = getBookingActor(req.session);
    const updates = req.body;
    if (!isAdmin && Object.keys(updates).some((field) => field !== "notes")) {
      throw new ForbiddenError("Only admin can change booking details other than notes");
    }
    if (Object.keys(updates).some((field) => !ADMIN_BOOKING_UPDATE_FIELDS.has(field))) {
      throw new BadRequestError("Booking updates contain unsupported fields");
    }

    const booking = await bookingService.updateBooking(
      req.params.id,
      updates,
      userId,
      isAdmin
    );

    res.json({
      success: true,
      message: "Booking updated successfully",
      data: { booking },
    });
  } catch (error) {
    if (error.message === "Booking not found") {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

export const getBookingWorkflows = asyncHandler(async (req, res) => {
  const workflows = await bookingService.getBookingWorkflows(req.params.id);
  return successResponse(res, workflows);
});

export const reconcileBookingAdjustment = asyncHandler(async (req, res) => {
  const adjustment = await bookingService.reconcileBookingAdjustment(
    req.params.id, req.params.adjustmentId, req.session.userId
  );
  return successResponse(res, { adjustment });
});

/**
 * @param {Object} req
 * @param {Object} res
 * @param {Function} next
 * @returns {Promise<void>}
 */
export const cancelBooking = async (req, res, next) => {
  try {
    const { isAdmin, userId } = getBookingActor(req.session);

    const booking = await bookingService.cancelBooking(req.params.id, userId, isAdmin);

    res.json({
      success: true,
      message: "Booking cancelled successfully",
      data: { booking },
    });
  } catch (error) {
    if (error.message === "Booking not found") {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

/**
 * @param {Object} req
 * @param {Object} res
 * @param {Function} next
 * @returns {Promise<void>}
 */
export const confirmBooking = async (req, res, next) => {
  try {
    const booking = await bookingService.confirmBooking(req.params.id);

    res.json({
      success: true,
      message: "Booking confirmed successfully",
      data: { booking },
    });
  } catch (error) {
    if (error.message === "Booking not found") {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

/**
 * @param {Object} req
 * @param {Object} res
 * @param {Function} next
 * @returns {Promise<void>}
 */
export const getBookingStats = async (req, res, next) => {
  try {
    const filters = {
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
    };

    const stats = await bookingService.getBookingStats(filters);

    res.json({
      success: true,
      data: { stats },
    });
  } catch (error) {
    next(error);
  }
};
