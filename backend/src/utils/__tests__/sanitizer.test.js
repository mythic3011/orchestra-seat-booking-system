import { jest } from "@jest/globals";

// These tests exercise credential and query normalization, not HTML parsing.
// Keep the unrelated CommonJS parser outside Jest's ESM module loader.
await jest.unstable_mockModule("sanitize-html", () => ({ default: jest.fn() }));
const { sanitizeObject } = await import("../sanitizer.js");
const { sanitizeQuery } = await import("../../middleware/sanitize.js");

describe("request sanitization preserves credentials and searches", () => {
  it("preserves every password character, including leading and trailing spaces", () => {
    const password = "  <A&b'\"1>  ";
    const input = Object.fromEntries([
      "password", "currentPassword", "newPassword", "confirmPassword", "passwordConfirm",
    ].map((key) => [key, password]));
    expect(sanitizeObject(input)).toEqual(input);
    expect(sanitizeObject({ nested: [input] })).toEqual({ nested: [input] });
  });

  it("trims search text without replacing punctuation with HTML entities", () => {
    expect(sanitizeObject({ search: "  Bach & Sons <Live>  " }))
      .toEqual({ search: "Bach & Sons <Live>" });
    const req = { query: { search: " Bach & Sons ", q: " <Live> " } };
    let continued = false;
    sanitizeQuery(req, {}, () => { continued = true; });
    expect(req.query).toEqual({ search: "Bach & Sons", q: "<Live>" });
    expect(continued).toBe(true);
  });

  it("retains ordinary field escaping and does not mutate input", () => {
    const input = { name: " <Guest> & Co. " };
    expect(sanitizeObject(input)).toEqual({ name: "&lt;Guest&gt; &amp; Co." });
    expect(input.name).toBe(" <Guest> & Co. ");
  });
});
