import { beforeEach, expect, it, jest } from "@jest/globals";

const query = jest.fn();
await jest.unstable_mockModule("../database.js", () => ({ default: { query } }));
const { PostgresSessionStore, PostgresRateStore } = await import("../securityStore.js");
const call = (store, method, ...args) => new Promise((resolve, reject) => {
  store[method](...args, (error, value) => error ? reject(error) : resolve(value));
});
beforeEach(() => jest.clearAllMocks());

it.each(["get", "set", "touch", "destroy"])("propagates database failure from session %s to the caller", async (method) => {
  const error = new Error("Database unavailable");
  query.mockRejectedValueOnce(error);
  const args = ["opaque-session"];
  if (["set", "touch"].includes(method)) {args.push({ cookie: {} });}
  await expect(call(new PostgresSessionStore(), method, ...args)).rejects.toBe(error);
});

it("returns null for a missing session and hashes session IDs before storage", async () => {
  query.mockResolvedValueOnce(null);
  await expect(call(new PostgresSessionStore(), "get", "opaque-session")).resolves.toBeNull();
  expect(query.mock.calls[0][1].bind[0]).toMatch(/^[a-f0-9]{64}$/);
  expect(query.mock.calls[0][1].bind[0]).not.toContain("opaque-session");
});

it("keeps rate subjects private and separates limiter namespaces", () => {
  const previous = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "fixture-only-secret";
  try {
    const store = new PostgresRateStore();
    store.init({ windowMs: 60_000 });
    const key = store.key("login", "private-fixture-identifier");
    expect(key).not.toContain("private-fixture-identifier");
    expect(store.key("mfa", "private-fixture-identifier")).not.toEqual(key);
  } finally {
    if (previous === undefined) {delete process.env.SESSION_SECRET;}
    else {process.env.SESSION_SECRET = previous;}
  }
});
