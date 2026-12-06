import { requestPolicy } from "#config/requestPolicy.js";
import { ForbiddenError } from "#utils/errors.js";
import { URL } from "node:url";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export function createOriginGuard({ origins, production }) {
  const trustedOrigins = new Set(origins);
  return (req, res, next) => {
    if (safeMethods.has(req.method)) {
      return next();
    }

    if (production && !req.secure) {
      throw new ForbiddenError("HTTPS is required", "HTTPS_REQUIRED");
    }

    const origin = req.get("Origin");
    let requestOrigin = origin;
    if (origin === undefined) {
      const referer = req.get("Referer");
      if (referer) {
        try {
          requestOrigin = new URL(referer).origin;
        } catch {
          throw new ForbiddenError("Request origin is not allowed", "UNTRUSTED_ORIGIN");
        }
      }
    }
    if (!trustedOrigins.has(requestOrigin)) {
      throw new ForbiddenError("Request origin is not allowed", "UNTRUSTED_ORIGIN");
    }

    return next();
  };
}

export const requireTrustedOrigin = createOriginGuard(requestPolicy);
