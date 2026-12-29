import { isIP } from "node:net";
import { URL } from "node:url";
import env from "./env.js";

export function parseRequestPolicy(environment) {
  const production = environment.NODE_ENV === "production";
  if (production && !environment.CORS_ORIGIN) {
    throw new Error("Production CORS_ORIGIN must explicitly configure HTTPS browser origins");
  }
  const origins = (environment.CORS_ORIGIN || "http://localhost:5173").split(",").map((entry) => {
    const value = entry.trim();
    let url;
    try {
      if ([...value].some((character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127)) {
        throw new Error("Invalid origin characters");
      }
      url = new URL(value);
    } catch {
      throw new Error("CORS_ORIGIN contains an invalid URL");
    }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        url.pathname !== "/" || url.search || url.hash) {
      throw new Error("CORS_ORIGIN must contain comma-separated HTTP(S) origins");
    }
    if (production && url.protocol !== "https:") {
      throw new Error("Production CORS_ORIGIN must use HTTPS");
    }
    return url.origin;
  });
  const proxies = environment.TRUST_PROXY ? environment.TRUST_PROXY.split(",").map((value) => value.trim()) : [];
  if (proxies.some((address) => !isIP(address) || address.includes("%"))) {
    throw new Error("TRUST_PROXY must contain comma-separated IPv4 or IPv6 addresses");
  }
  return Object.freeze({ production, origins: Object.freeze([...new Set(origins)]),
    proxies: Object.freeze([...new Set(proxies)]) });
}

export const requestPolicy = parseRequestPolicy(env);
