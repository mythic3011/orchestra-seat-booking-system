import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PerformanceFilter } from "@components/PerformanceFilter.js";

let filter;
const navigate = (query) => {
  window.history.replaceState({}, "", `/?${query}`);
  window.dispatchEvent(new window.PopStateEvent("popstate"));
};
const create = (options = {}) => {
  filter = new PerformanceFilter("#filter", {
    debounceDelay: 20,
    performances: [{ id: 1, title: "Alpha" }, { id: 2, title: "Beta" }],
    ...options,
  });
  filter.render();
  return filter;
};
beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState({}, "", "/?search=Alpha");
  document.body.innerHTML = "<div id=filter></div>";
});
afterEach(() => {
  filter?.destroy();
  vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/");
});

test("history notifications update controls and the results seen by subscribers", () => {
  create();
  const results = [];
  filter.onFilterChange(() => results.push(filter.getFilteredResults().map(item => item.id)));
  navigate("search=Beta");
  expect(document.querySelector("[id=filter-search]").value).toBe("Beta");
  navigate("search=Alpha");
  expect(document.querySelector("[id=filter-search]").value).toBe("Alpha");
  expect(results).toEqual([[2], [1]]);
});

test("history clears omitted fields back to their declared defaults", () => {
  create(); navigate("status=sold_out&page=3");
  expect(filter.getFilters()).toMatchObject({ search: "", status: "sold_out", page: 3 });
  expect(document.querySelector("[id=filter-search]").value).toBe("");
  expect(document.querySelector("[id=filter-status]").value).toBe("sold_out");
});

test("history cancels pending search and releases old autocomplete rows", () => {
  create(); filter.handleSearchInput("pending"); filter.showAutocomplete([{ title: "old" }]);
  const row = document.querySelector(".autocomplete-item");
  const select = vi.spyOn(filter, "selectAutocompleteItem");
  navigate("search=Beta"); row.click(); vi.advanceTimersByTime(20);
  expect(filter.filters.search).toBe("Beta");
  expect(filter.autocompleteVisible).toBe(false);
  expect(select).not.toHaveBeenCalled();
});

test("history application does not rewrite or append a history entry", () => {
  create(); window.history.replaceState({}, "", "/?search=Beta&unrelated=001#section");
  const replace = vi.spyOn(window.history, "replaceState");
  const push = vi.spyOn(window.history, "pushState");
  const changed = vi.fn(); filter.onFilterChange(changed);
  window.dispatchEvent(new window.PopStateEvent("popstate"));
  expect(changed).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled(); expect(push).not.toHaveBeenCalled();
  expect(window.location.hash).toBe("#section");
});

test("ordinary input with URL sync emits once without subscription recursion", () => {
  create(); const changed = vi.fn(); filter.onFilterChange(changed);
  filter.handleSearchInput("Beta"); vi.advanceTimersByTime(20);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(new URLSearchParams(window.location.search).get("search")).toBe("Beta");
});

test("destroyed and URL-disabled filters ignore history", () => {
  create(); const update = vi.spyOn(filter, "updateUI"); filter.destroy(); navigate("search=Beta");
  expect(update).not.toHaveBeenCalled();
  document.body.innerHTML = "<div id=filter></div>";
  create({ enableURLSync: false }); const changed = vi.fn(); filter.onFilterChange(changed);
  navigate("search=Alpha"); expect(filter.filters.search).toBe(""); expect(changed).not.toHaveBeenCalled();
});
