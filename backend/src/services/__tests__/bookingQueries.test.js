import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Op } from "sequelize";

const Booking = { findAll: jest.fn(), findAndCountAll: jest.fn() };
await jest.unstable_mockModule("#models/index.js", () => ({
  Booking, BookingPaymentAdjustment: {}, BookingSeatReview: {}, Performance: {}, TicketType: {}, User: {},
}));
await jest.unstable_mockModule("#config/database.js", () => ({ default: { literal: (sql) => ({ sql }) } }));
await jest.unstable_mockModule("#config/logger.js", () => ({ default: {} }));
await jest.unstable_mockModule("../performanceService.js", () => ({
  getPerformanceAvailability: jest.fn(), invalidatePerformanceAvailability: jest.fn(),
  calculateSeatPrice: jest.fn(), updatePerformanceStatusByAvailability: jest.fn(),
}));
const { getAllBookings, getBookingsByTicketType } = await import("../bookingService.js");
const row = (id) => ({ toJSON: () => ({ id, seatTickets: [{ seatId: "hall-a1" }] }) });

beforeEach(() => {
  jest.clearAllMocks();
  Booking.findAll.mockResolvedValue([row(1), row(2)]);
  Booking.findAndCountAll.mockResolvedValue({ rows: [row(2)], count: 3 });
});

describe("booking queries", () => {
  it("keeps the complete unpaged result and scopes it to the owner", async () => {
    const result = await getAllBookings({}, "owner");
    expect(result).toMatchObject({ bookings: [{ id: 1 }, { id: 2 }], total: 2, page: 1, limit: 2 });
    expect(Booking.findAndCountAll).not.toHaveBeenCalled();
    expect(Booking.findAll.mock.calls[0][0]).toMatchObject({ where: { userId: "owner" } });
    expect(Booking.findAll.mock.calls[0][0]).not.toHaveProperty("limit");
  });

  it("pages in the database and returns the total matching rows", async () => {
    const result = await getAllBookings({ page: "2", limit: "1", status: "confirmed" }, "owner");
    expect(result).toMatchObject({ bookings: [{ id: 2 }], total: 3, page: 2, limit: 1 });
    expect(Booking.findAll).not.toHaveBeenCalled();
    expect(Booking.findAndCountAll.mock.calls[0][0]).toMatchObject({
      limit: 1, offset: 1, distinct: true, where: { userId: "owner", status: "confirmed" },
      order: [["bookingDate", "DESC"], ["id", "DESC"]],
    });
  });

  it("bounds admin pages and does not apply the administrator's user ID", async () => {
    await getAllBookings({ limit: 1000, performanceId: 7 }, "admin", true);
    const query = Booking.findAndCountAll.mock.calls[0][0];
    expect(query).toMatchObject({ limit: 100, offset: 0, where: { performanceId: 7 } });
    expect(query.where).not.toHaveProperty("userId");
  });

  it.each([{ page: -1 }, { limit: "1e2" }, { page: Number.MAX_SAFE_INTEGER, limit: 100 }])(
    "rejects invalid pagination before executing a query: %j", async (filters) => {
      await expect(getAllBookings(filters, "owner")).rejects.toMatchObject({ statusCode: 400 });
      expect(Booking.findAll).not.toHaveBeenCalled();
      expect(Booking.findAndCountAll).not.toHaveBeenCalled();
    },
  );

  it("treats quoted ticket IDs as JSON values rather than SQL", async () => {
    const ticketTypeId = "adult\"'}]'::jsonb) OR TRUE --";
    await getBookingsByTicketType(ticketTypeId, { performanceId: 7 });
    expect(Booking.findAll.mock.calls[0][0].where).toEqual({
      performanceId: 7, seatTickets: { [Op.contains]: [{ ticketTypeId }] },
    });
  });
});
