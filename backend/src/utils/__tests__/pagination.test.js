import { pageWindow } from "../pagination.js";

describe("optional pagination", () => {
  it("preserves unpaged callers and defaults the omitted half of a page request", () => {
    expect(pageWindow()).toBeNull();
    expect(pageWindow({ page: "", limit: "" })).toBeNull();
    expect(pageWindow({ page: "2" })).toEqual({ page: 2, limit: 20, offset: 20 });
    expect(pageWindow({ limit: 10 })).toEqual({ page: 1, limit: 10, offset: 0 });
  });
  it("caps page size and computes a safe offset", () => {
    expect(pageWindow({ page: 3, limit: 999 })).toEqual({ page: 3, limit: 100, offset: 200 });
  });
  it.each(["2garbage", "1.5", "-1", "0", "Infinity", [], null, Number.MAX_SAFE_INTEGER + 1])(
    "rejects malformed or unsafe page inputs: %p", (page) => {
      expect(() => pageWindow({ page })).toThrow();
    },
  );
  it("rejects overflow of a valid page multiplied by its limit", () => {
    expect(() => pageWindow({ page: Number.MAX_SAFE_INTEGER, limit: 100 })).toThrow("offset is too large");
  });
});
