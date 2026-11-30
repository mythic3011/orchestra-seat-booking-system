import { jest } from "@jest/globals";
import { BadRequestError } from "#utils/errors.js";

await jest.unstable_mockModule("#config/logger.js", () => ({
  default: { error: jest.fn() },
}));

const { errorHandler } = await import("../errorHandler.js");

const respondTo = (error) => {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  errorHandler(error, { method: "GET", originalUrl: "/example" }, res);
  return res;
};

it("uses a stable public response for unexpected failures", () => {
  const res = respondTo(new Error("Database connection unavailable"));
  expect(res.status).toHaveBeenCalledWith(500);
  expect(res.json).toHaveBeenCalledWith({ success: false, message: "Internal server error" });
});

it("keeps typed validation messages actionable", () => {
  const res = respondTo(new BadRequestError("Select a valid showtime"));
  expect(res.status).toHaveBeenCalledWith(400);
  expect(res.json).toHaveBeenCalledWith({
    success: false,
    message: "Select a valid showtime",
    code: "BAD_REQUEST",
  });
});
