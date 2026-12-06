import { PostgresRateStore } from "#config/securityStore.js";
import rateLimit from "express-rate-limit";

const isDevelopment = process.env.NODE_ENV === "development";

const bypassLimiter = (req, res, next) => next();

const createLimiter = (namespace, config, subject = (req) => req.ip) => {
  if (isDevelopment) {
    return bypassLimiter;
  }
  if (process.env.NODE_ENV === "production") {
    const store = new PostgresRateStore();
    return rateLimit({ ...config, store, keyGenerator: (req) => store.key(namespace, subject(req)) });
  }
  return rateLimit({ ...config, keyGenerator: subject });
};

const authLimit = {
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    success: false,
    message: "Too many login attempts. Please try again in 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
};

export const authLimiter = createLimiter("auth-ip", authLimit);
export const loginIdentifierLimiter = createLimiter("auth-identifier", {
  ...authLimit,
  max: 10,
}, (req) => (req.body.username || req.body.email).trim().toLowerCase());

export const mfaLimiter = createLimiter("admin-mfa", authLimit,
  (req) => req.session?.mfaPending?.userId || req.ip);

export const apiLimiter = createLimiter("api", {
  skip: (req) => req.path === "/health" && ["GET", "HEAD"].includes(req.method),
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW || "15") * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX || "100"),
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const bookingLimiter = createLimiter("booking", {
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: {
    success: false,
    message: "Too many booking attempts. Please try again in 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const uploadLimiter = createLimiter("upload", {
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: {
    success: false,
    message: "Too many upload requests. Please try again in an hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
