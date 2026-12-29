import session from "express-session";
import createMemoryStore from "memorystore";
import env from "./env.js";
import { PostgresSessionStore, SESSION_LIFETIME } from "./securityStore.js";

if (!env.SESSION_SECRET) {
  throw new Error(
    "SESSION_SECRET environment variable is required. Please set it in your .env file."
  );
}

if (env.SESSION_SECRET.length < 32) {
  throw new Error("SESSION_SECRET must be at least 32 characters long for security.");
}

const MemoryStore = createMemoryStore(session);

export const sessionConfig = {
  secret: env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: env.NODE_ENV === "production"
    ? new PostgresSessionStore()
    : new MemoryStore({ checkPeriod: SESSION_LIFETIME }),
  cookie: {
    secure: env.NODE_ENV === "production",
    httpOnly: true,
    maxAge: SESSION_LIFETIME,
    sameSite: env.NODE_ENV === "production" ? "strict" : "lax",
  },
  name: "wom.sid",
};
