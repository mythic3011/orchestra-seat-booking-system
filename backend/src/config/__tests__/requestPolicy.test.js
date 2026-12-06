import { parseRequestPolicy } from "../requestPolicy.js";

it("normalizes explicit origins and keeps direct connections untrusted by default", () => {
  expect(parseRequestPolicy({ CORS_ORIGIN: "https://BOOKING.example.invalid:443/,https://booking.example.invalid" }))
    .toEqual({ production: false, origins: ["https://booking.example.invalid"], proxies: [] });
});

it("retains the development origin default", () => {
  expect(parseRequestPolicy({}).origins).toEqual(["http://localhost:5173"]);
});

it.each([undefined, "http://booking.example.invalid"])("requires explicit HTTPS origins in production: %p", (CORS_ORIGIN) => {
  expect(() => parseRequestPolicy({ NODE_ENV: "production", CORS_ORIGIN })).toThrow(/Production CORS_ORIGIN/);
});

it.each(["*", "null", "https://user:password@example.invalid", "https://example.invalid/path",
  "https://example.invalid?query=1", "https://example.invalid/#fragment", "https://exam\nple.invalid", "https://example.invalid,"])
("rejects invalid or overbroad origin configuration: %s", (CORS_ORIGIN) => {
  expect(() => parseRequestPolicy({ CORS_ORIGIN })).toThrow(/CORS_ORIGIN/);
});

it.each(["true", "1", "loopback", "192.0.2.10/24", "proxy.example.invalid", "192.0.2.10,", "fe80::1%eth0"])
("rejects proxy configuration other than explicit IP addresses: %s", (TRUST_PROXY) => {
  expect(() => parseRequestPolicy({ TRUST_PROXY })).toThrow(/TRUST_PROXY/);
});

it("accepts explicit IPv4 and IPv6 proxy peers and freezes the policy", () => {
  const policy = parseRequestPolicy({ TRUST_PROXY: "192.0.2.10, ::1,192.0.2.10" });
  expect(policy.proxies).toEqual(["192.0.2.10", "::1"]);
  expect(Object.isFrozen(policy)).toBe(true);
  expect(Object.isFrozen(policy.origins)).toBe(true);
  expect(Object.isFrozen(policy.proxies)).toBe(true);
});
