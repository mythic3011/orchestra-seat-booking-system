import { jest } from "@jest/globals";

const getUserStats = jest.fn().mockResolvedValue({ totalBookings: 2 });
await jest.unstable_mockModule("#services/statsService.js", () => ({
  statsService: { getUserStats },
}));
const controller = await import("../statsController.js");

it("loads statistics for the session identity without requiring req.user", async () => {
  const req = { session: { userId: "session-user" }, query: { userId: "other-user" } };
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const next = jest.fn();
  await controller.getUserStats(req, res, next);
  expect(getUserStats).toHaveBeenCalledWith("session-user");
  expect(next).not.toHaveBeenCalled();
  expect(res.status).toHaveBeenCalledWith(200);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
    success: true, data: { totalBookings: 2 },
  }));
});
