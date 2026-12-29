import { jest } from "@jest/globals";
import express from "express";
import "express-async-errors";
import request from "supertest";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
let role = "user";
const controller = jest.fn((req, res) => res.json({ id: req.params.id }));

await jest.unstable_mockModule("#models/index.js", () => ({
  User: { findByPk: jest.fn(async (id) => ({ id, role, status: "active", name: "Test" })) },
}));
await jest.unstable_mockModule("#config/database.js", () => ({
  default: { query: jest.fn(async () => null) },
}));
await jest.unstable_mockModule("#config/env.js", () => ({
  default: { ADMIN_MFA_MODE: "staged" },
}));
await jest.unstable_mockModule("#controllers/userController.js", () => Object.fromEntries([
  "getAllUsers", "getUserById", "createUser", "updateUser", "deleteUser", "deleteSelf",
  "getUserBookings", "uploadProfileImage",
].map((name) => [name, controller])));
await jest.unstable_mockModule("#config/multer.js", () => ({
  uploadSingle: (_req, _res, next) => next(),
}));
await jest.unstable_mockModule("#middleware/rateLimiter.js", () => ({
  uploadLimiter: (_req, _res, next) => next(),
}));
const { default: router } = await import("../users.js");

const app = express();
app.use((req, _res, next) => {
  req.session = { userId: owner };
  next();
});
app.use("/users", router);
app.use((error, _req, res, _next) => res.status(error.statusCode || 500).json({ message: error.message }));

describe.each(["", "/bookings"])("GET /users/:id%s ownership", (suffix) => {
  beforeEach(() => {
    role = "user";
    controller.mockClear();
  });

  it("denies another user's request before reaching the controller", async () => {
    await request(app).get(`/users/${other}${suffix}`).expect(403);
    expect(controller).not.toHaveBeenCalled();
  });

  it("allows the owner", async () => {
    await request(app).get(`/users/${owner}${suffix}`).expect(200);
    expect(controller).toHaveBeenCalledTimes(1);
  });

  it("allows an active admin", async () => {
    role = "admin";
    await request(app).get(`/users/${other}${suffix}`).expect(200);
    expect(controller).toHaveBeenCalledTimes(1);
  });
});
