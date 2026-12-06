import { BadRequestError } from "./errors.js";

const MAX_PAGE_SIZE = 100;

/**
 * Apply page/limit only when the caller asked for them.
 * Unpaged callers keep the full result set.
 * @param {{page?: unknown, limit?: unknown}} [filters]
 * @returns {{page: number, limit: number, offset: number}|null}
 */
export function pageWindow(filters = {}) {
  const hasPage = filters.page !== undefined && filters.page !== "";
  const hasLimit = filters.limit !== undefined && filters.limit !== "";
  if (!hasPage && !hasLimit) {
    return null;
  }

  const positiveInteger = (value, fallback, name) => {
    if (value === undefined || value === "") {return fallback;}
    if ((typeof value !== "string" && typeof value !== "number") ||
        !/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
      throw new BadRequestError(`${name} must be a positive safe integer`);
    }
    return Number(value);
  };
  const limit = Math.min(positiveInteger(filters.limit, 20, "limit"), MAX_PAGE_SIZE);
  const page = positiveInteger(filters.page, 1, "page");
  const offset = (page - 1) * limit;
  if (!Number.isSafeInteger(offset)) {throw new BadRequestError("Pagination offset is too large");}
  return { page, limit, offset };
}
