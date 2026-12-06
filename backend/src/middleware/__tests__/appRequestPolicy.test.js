import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const origin = "https://booking.example.invalid";
const pass = (_req, _res, next) => next();
const sanitize = jest.fn(pass);
const limit = jest.fn(pass);
const authenticate = jest.fn();
const warn = jest.fn();
jest.unstable_mockModule("#config/database.js", () => ({ default: { authenticate } }));
jest.unstable_mockModule("#config/requestPolicy.js", () => ({
  requestPolicy: { production: true, origins: [origin], proxies: ["127.0.0.1", "::1"] },
}));
jest.unstable_mockModule("#config/session.js", () => ({ sessionConfig: {
  secret: "app-request-policy-fixture-secret-at-least-32-characters", resave: false,
  saveUninitialized: false, cookie: { secure: true, httpOnly: true, sameSite: "strict" },
} }));
jest.unstable_mockModule("#utils/fileCleanup.js", () => ({ ensureUploadDirExists: jest.fn() }));
jest.unstable_mockModule("#config/logger.js", () => ({ requestLogger: pass, default: { warn } }));
jest.unstable_mockModule("#config/openapi.js", () => ({ openApiSpec: {} }));
jest.unstable_mockModule("@scalar/express-api-reference", () => ({ apiReference: () => pass }));
jest.unstable_mockModule("../rateLimiter.js", () => ({ apiLimiter: limit }));
jest.unstable_mockModule("../sanitize.js", () => ({ sanitizeAll: sanitize }));
jest.unstable_mockModule("../errorHandler.js", () => ({
  notFound: (_req, res) => res.sendStatus(404),
  errorHandler: (error, _req, res, _next) => res.status(error.statusCode || error.status || 500).json({ code: error.code }),
}));
for (const route of ["auth", "users", "performances", "bookings", "venues", "ticketTypes", "stats", "constants", "devTools", "images"]) {
  jest.unstable_mockModule(`../../routes/${route}.js`, () => {
    const router = express.Router();
    router.post("/fixture", (req, res) => {
      req.session.fixture = true;
      res.json({ ip: req.ip, secure: req.secure, body: req.body });
    });
    return { default: router };
  });
}
const { default: app } = await import("../../app.js");
beforeEach(() => jest.clearAllMocks());

it("enforces origin and HTTPS before body parsing or session creation in the actual app", async () => {
  const response = await request(app).post("/api/auth/fixture").set("Origin", origin)
    .set("Content-Type", "application/json").send("invalid JSON");
  expect(response.status).toBe(403);
  expect(response.body.code).toBe("HTTPS_REQUIRED");
  expect(limit).toHaveBeenCalledTimes(1);
  expect(sanitize).not.toHaveBeenCalled();
  expect(response.headers["set-cookie"]).toBeUndefined();
});

it("uses the shared origin policy and proxy allowlist for real app routes and cookies", async () => {
  const response = await request(app).post("/api/auth/fixture").set("Origin", origin)
    .set("X-Forwarded-Proto", "https").set("X-Forwarded-For", "198.51.100.7").send({ fixture: true });
  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ip: "198.51.100.7", secure: true, body: { fixture: true } });
  expect(response.headers["access-control-allow-origin"]).toBe(origin);
  expect(response.headers["set-cookie"][0]).toMatch(/; Secure/);
  expect(sanitize).toHaveBeenCalledTimes(1);
});

it("rejects foreign origins before parsing bodies in the actual app", async () => {
  const response = await request(app).post("/api/auth/fixture").set("Origin", "https://other.example.invalid")
    .set("X-Forwarded-Proto", "https").set("Content-Type", "application/json").send("invalid JSON");
  expect(response.status).toBe(403);
  expect(response.body.code).toBe("UNTRUSTED_ORIGIN");
  expect(sanitize).not.toHaveBeenCalled();
  expect(response.headers["access-control-allow-origin"]).toBeUndefined();
});

it("reports a database outage without exposing its internal error in the public health response or log", async () => {
  const internalError = new Error("fixture database hostname and connection details");
  authenticate.mockRejectedValueOnce(internalError);
  const response = await request(app).get("/api/health");
  expect(response.status).toBe(503);
  expect(response.body).toMatchObject({ success: false, status: "unhealthy", services: { database: "unhealthy" } });
  expect(response.body).not.toHaveProperty("error");
  expect(response.text).not.toContain(internalError.message);
  expect(warn).toHaveBeenCalledWith("Health check could not connect to the database");
});

it("keeps the successful database health response", async () => {
  authenticate.mockResolvedValueOnce(undefined);
  const response = await request(app).get("/api/health");
  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({ success: true, status: "healthy", services: { database: "healthy" } });
  expect(warn).not.toHaveBeenCalled();
});
