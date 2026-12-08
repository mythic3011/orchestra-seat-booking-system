import { afterEach, beforeEach, expect, test } from "vitest";
import { PerformanceFilter } from "@components/PerformanceFilter.js";
import { URLQueryManager } from "../../core/URLQueryManager.js";
let filters; let managers;
beforeEach(() => { filters = []; managers = []; document.body.innerHTML = "<div id=filters></div>"; });
afterEach(() => { filters.forEach(filter => filter.destroy()); managers.forEach(manager => manager.destroy()); window.history.replaceState({}, "", "/"); document.body.innerHTML = ""; });

test.each(["0", "001", "false", "true", "null"])("text filters preserve URL search %s exactly", search => {
  window.history.replaceState({}, "", `/?${new URLSearchParams({ search })}`);
  const filter = new PerformanceFilter("#filters", { performances: [{ id: 1, title: search }, { id: 2, title: "Orchestra" }] }); filters.push(filter); filter.render();
  expect(filter.filters.search).toBe(search); expect(document.getElementById("filter-search").value).toBe(search);
  expect(() => filter.applyFilters()).not.toThrow(); expect(filter.applyFilters().map(item => item.id)).toEqual([1]);
});

test("a numeric-looking search does not throw during filter application", () => {
  window.history.replaceState({}, "", "/?search=12");
  const filter = new PerformanceFilter("#filters", { performances: [{ id: 1, title: "12" }] }); filters.push(filter);
  expect(() => filter.applyFilters()).not.toThrow();
});

test("declared text venue IDs retain leading zeros across URL round trips", () => {
  window.history.replaceState({}, "", "/?venue=001&search=false&page=2&untyped=false");
  const manager = new URLQueryManager({ venue: "", search: "", page: 1 }); managers.push(manager);
  expect(manager.getParams()).toMatchObject({ venue: "001", search: "false", page: 2, untyped: false });
  manager.syncToURL(true); manager.syncFromURL();
  expect(manager.getParams()).toMatchObject({ venue: "001", search: "false", page: 2, untyped: false });
});

test("popstate keeps declared text values while notifying subscribers", () => {
  const manager = new URLQueryManager({ search: "" }); managers.push(manager); const seen = [];
  manager.subscribe(params => seen.push(params)); window.history.replaceState({}, "", "/?search=001");
  window.dispatchEvent(new window.PopStateEvent("popstate")); expect(seen).toEqual([{ search: "001" }]);
});

test("untyped values retain the existing generic conversion", () => {
  window.history.replaceState({}, "", "/?id=001&yes=true&no=false&empty=null&word=music");
  const manager = new URLQueryManager({ id: null }); managers.push(manager);
  expect(manager.getParams()).toEqual({ id: 1, yes: true, no: false, empty: null, word: "music" });
});

test("query serialization excludes defaults and empty values consistently", () => {
  const manager = new URLQueryManager({ page: 1, search: "" }); managers.push(manager);
  manager.setParams({ page: 1, search: "A & \"B\"", omitted: "", absent: null, flag: false, count: 0 }, { replaceState: true });
  const query = manager.getQueryString(); expect(window.location.search).toBe(`?${query}`);
  expect(manager.getFullURL()).toBe(`${window.location.origin}/?${query}`);
  expect(new URLSearchParams(query).get("search")).toBe("A & \"B\"");
  expect(new URLSearchParams(query).has("page")).toBe(false);
  expect(new URLSearchParams(query).get("flag")).toBe("false"); expect(new URLSearchParams(query).get("count")).toBe("0");
});
