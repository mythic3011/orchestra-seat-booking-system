import { requestPolicy } from "./requestPolicy.js";

export const trustedOrigins = requestPolicy.origins;

export const corsConfig = {
  origin: trustedOrigins,
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};
