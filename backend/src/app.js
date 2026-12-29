import "express-async-errors";
import express from "express";
import session from "express-session";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import { apiReference } from "@scalar/express-api-reference";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import { ensureUploadDirExists } from "./utils/fileCleanup.js";

await ensureUploadDirExists();

import "./config/env.js";
import { corsConfig } from "./config/cors.js";
import { requestPolicy } from "./config/requestPolicy.js";
import { sessionConfig } from "./config/session.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { apiLimiter } from "./middleware/rateLimiter.js";
import { openApiSpec } from "./config/openapi.js";
import logger, { requestLogger } from "./config/logger.js";
import { sanitizeAll } from "./middleware/sanitize.js";
import { requireTrustedOrigin } from "./middleware/requestOrigin.js";
import { requestId } from "./middleware/requestId.js";
import { performanceMonitor } from "./middleware/performance.js";

import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import performanceRoutes from "./routes/performances.js";
import bookingRoutes from "./routes/bookings.js";
import venueRoutes from "./routes/venues.js";
import ticketTypeRoutes from "./routes/ticketTypes.js";
import statsRoutes from "./routes/stats.js";
import constantsRoutes from "./routes/constants.js";
import devToolsRoutes from "./routes/devTools.js";
import imageRoutes from "./routes/images.js";

const app = express();
if (requestPolicy.proxies.length) {
  app.set("trust proxy", requestPolicy.proxies);
}

app.use(compression());

app.use((req, res, next) => {
  if (req.path === "/docs") {
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            "'wasm-unsafe-eval'",
            "https://cdn.jsdelivr.net",
          ],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: [
            "'self'",
            "data:",
            "https://fonts.gstatic.com",
            "https://cdn.jsdelivr.net",
          ],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'"],
          workerSrc: ["'self'", "blob:"],
        },
      },
    })(req, res, next);
  } else {
    helmet()(req, res, next);
  }
});

app.use(cors(corsConfig));

app.use(requestId);

if (process.env.NODE_ENV === "development") {
  app.use(morgan("dev"));
  app.use(performanceMonitor);
}
app.use(requestLogger);
app.use("/api", apiLimiter, requireTrustedOrigin);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

app.use(sanitizeAll);

app.use(cookieParser());

app.use(session(sessionConfig));

app.use("/uploads", express.static(path.join(__dirname, "../public/uploads"), {
  maxAge: "1y",
  immutable: true,
  setHeaders: (res) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Cache-Control", "public, max-age=31536000, immutable");
  }
}));
app.use("/assets", express.static(path.join(__dirname, "../public/assets")));

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Western Orchestral Music Booking System API",
    version: "1.0.0",
    documentation: "/docs",
    endpoints: {
      auth: "/api/auth",
      users: "/api/users",
      performances: "/api/performances",
      bookings: "/api/bookings",
      venues: "/api/venues",
      ticketTypes: "/api/ticket-types",
      stats: "/api/stats",
      constants: "/api/constants",
      image: "/api/image",
    },
  });
});

app.get("/api", (req, res) => {
  res.json({
    success: true,
    message: "API is running",
  });
});

app.get("/api/health", async (req, res) => {
  const health = {
    success: true,
    status: "healthy",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: "1.0.0",
    services: {
      api: "healthy",
      database: "unknown",
    },
  };

  try {
    const sequelizeModule = await import("./config/database.js");
    const sequelize = sequelizeModule.default;
    await sequelize.authenticate();
    health.services.database = "healthy";
  } catch {
    health.success = false;
    health.status = "unhealthy";
    health.services.database = "unhealthy";
    logger.warn("Health check could not connect to the database");
  }

  const statusCode = health.success ? 200 : 503;
  res.status(statusCode).json(health);
});

app.use(
  "/docs",
  apiReference({
    content: openApiSpec,
    theme: "purple",
    layout: "modern",
  })
);
// return json for openapi docs
app.get("/api/openapi.json", (req, res) => {
  res.json(openApiSpec);
});

// registered routes

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/performances", performanceRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/venues", venueRoutes);
app.use("/api/ticket-types", ticketTypeRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/constants", constantsRoutes);
app.use("/api/image", imageRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
