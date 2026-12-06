import { jest } from "@jest/globals";
import express from "express";
import session from "express-session";
import request from "supertest";
import { createOriginGuard } from "../requestOrigin.js";
import { parseRequestPolicy } from "#config/requestPolicy.js";

const origin = "https://booking.example.invalid";
const policy = (overrides = {}) => parseRequestPolicy({ NODE_ENV: "production", CORS_ORIGIN: origin, ...overrides });
const fakeRequest = (method, headers = {}, secure = true) => ({ method, secure, get: (name) => headers[name] });

it("allows safe methods and writes from a configured Origin or Referer", () => {
  const guard = createOriginGuard(policy());
  const next = jest.fn();
  for (const method of ["GET", "HEAD", "OPTIONS"]) {
    guard(fakeRequest(method, {}, false), {}, next);
  }
  guard(fakeRequest("POST", { Origin: origin }), {}, next);
  guard(fakeRequest("PUT", { Referer: `${origin}/profile` }), {}, next);
  expect(next).toHaveBeenCalledTimes(5);
});

it.each(["POST", "PUT", "PATCH", "DELETE"])("rejects missing or untrusted origins for %s", (method) => {
  const guard = createOriginGuard(policy());
  for (const headers of [{}, { Origin: "null" }, { Referer: "not a URL" },
    { Origin: "https://other.example.invalid", Referer: `${origin}/profile` },
    { Origin: `${origin}.attacker.invalid` }]) {
    expect(() => guard(fakeRequest(method, headers), {}, jest.fn())).toThrow("Request origin is not allowed");
  }
});

const application = (requestPolicy) => {
  const app = express();
  const parseBody = jest.fn();
  app.set("trust proxy", requestPolicy.proxies.length ? requestPolicy.proxies : false);
  app.use(createOriginGuard(requestPolicy));
  app.use(express.json({ verify: parseBody }));
  app.use(session({ secret: "request-policy-fixture-secret-at-least-32-characters", resave: false,
    saveUninitialized: false, cookie: { secure: true, httpOnly: true, sameSite: "strict" } }));
  app.get("/", (req, res) => res.json({ ip: req.ip, secure: req.secure }));
  app.post("/", (req, res) => { req.session.fixture = true; res.json({ ip: req.ip, secure: req.secure }); });
  app.use((error, _req, res, _next) => res.status(error.statusCode || 500).json({ code: error.code }));
  return { app, parseBody };
};

it("rejects untrusted forwarding headers before parsing a write body", async () => {
  const { app, parseBody } = application(policy({ TRUST_PROXY: "192.0.2.10" }));
  const response = await request(app).post("/").set("Origin", origin).set("X-Forwarded-Proto", "https")
    .set("X-Forwarded-For", "198.51.100.7").set("Content-Type", "application/json").send("invalid JSON");
  expect(response.status).toBe(403);
  expect(response.body.code).toBe("HTTPS_REQUIRED");
  expect(response.headers["set-cookie"]).toBeUndefined();
  expect(parseBody).not.toHaveBeenCalled();
  const read = await request(app).get("/").set("X-Forwarded-Proto", "https").set("X-Forwarded-For", "198.51.100.7");
  expect(read.body.secure).toBe(false);
  expect(read.body.ip).not.toBe("198.51.100.7");
});

it("accepts trusted TLS forwarding and emits a secure session cookie", async () => {
  const { app } = application(policy({ TRUST_PROXY: "127.0.0.1,::1" }));
  const response = await request(app).post("/").set("Origin", origin).set("X-Forwarded-Proto", "https")
    .set("X-Forwarded-For", "198.51.100.7").send({ fixture: true });
  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ip: "198.51.100.7", secure: true });
  expect(response.headers["set-cookie"][0]).toMatch(/; Secure/);
  expect(response.headers["set-cookie"][0]).toMatch(/; HttpOnly/);
  expect(response.headers["set-cookie"][0]).toMatch(/; SameSite=Strict/);
});

it("stops client-IP trust at an untrusted intermediate proxy", async () => {
  const { app } = application(policy({ TRUST_PROXY: "127.0.0.1,::1" }));
  const response = await request(app).get("/").set("X-Forwarded-For", "198.51.100.7, 203.0.113.10");
  expect(response.body.ip).toBe("203.0.113.10");
});

it("rejects an untrusted browser origin even through the trusted TLS proxy", async () => {
  const { app, parseBody } = application(policy({ TRUST_PROXY: "127.0.0.1,::1" }));
  const response = await request(app).post("/").set("Origin", "https://other.example.invalid")
    .set("X-Forwarded-Proto", "https").send({ fixture: true });
  expect(response.status).toBe(403);
  expect(response.body.code).toBe("UNTRUSTED_ORIGIN");
  expect(parseBody).not.toHaveBeenCalled();
});
