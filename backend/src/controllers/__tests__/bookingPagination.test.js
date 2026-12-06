import { beforeEach, expect, it, jest } from "@jest/globals";

const getAllBookings = jest.fn();
await jest.unstable_mockModule("#services/bookingService.js", () => ({ getAllBookings }));
const controller = await import("../bookingController.js");

beforeEach(() => jest.clearAllMocks());

it("returns page metadata and derives the actor from the session", async () => {
  const bookings = [{ id: 5 }];
  getAllBookings.mockResolvedValue({ bookings, total: 12, page: 2, limit: 5 });
  const req = {
    session: { userId: "owner", userRole: "user" },
    query: { page: "2", limit: "5", userId: "another-user", isAdmin: true },
  };
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const next = jest.fn();
  await controller.getAllBookings(req, res, next);
  expect(getAllBookings).toHaveBeenCalledWith(expect.objectContaining({ page: "2", limit: "5" }), "owner", false);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
    data: { bookings, count: 12, page: 2, limit: 5 },
  }));
  expect(next).not.toHaveBeenCalled();
});
