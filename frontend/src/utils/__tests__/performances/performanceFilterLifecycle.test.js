import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PerformanceFilter } from "@components/PerformanceFilter.js";
import { URLQueryManager } from "../../core/URLQueryManager.js";
let filters; let managers;
const create = (container = "#first", options = {}) => { const filter = new PerformanceFilter(container, { enableURLSync: false, debounceDelay: 20, ...options }); filters.push(filter); filter.render(); return filter; };
beforeEach(() => { vi.useFakeTimers(); filters = []; managers = []; document.body.innerHTML = "<div id=first></div><div id=second></div>"; });
afterEach(() => { filters.forEach(filter => filter.destroy()); managers.forEach(manager => manager.destroy()); vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

test("two filters attach only to their own controls", () => {
  const first = create(); const second = create("#second"); const a = vi.fn(); const b = vi.fn();
  first.onFilterChange(a); second.onFilterChange(b);
  const input = document.querySelector("#second #filter-search"); input.value = "second"; input.dispatchEvent(new window.Event("input")); vi.advanceTimersByTime(20);
  expect(first.filters.search).toBe(""); expect(second.filters.search).toBe("second"); expect(a).not.toHaveBeenCalled(); expect(b).toHaveBeenCalledTimes(1);
});

test("destroy removes the document click listener", () => {
  const filter = create(); const hide = vi.spyOn(filter, "hideAutocomplete"); filter.destroy(); document.body.click();
  expect(hide).not.toHaveBeenCalled();
});

test("rerender replaces its document listener instead of accumulating it", () => {
  const filter = create(); filter.render(); filter.render(); const hide = vi.spyOn(filter, "hideAutocomplete"); document.body.click();
  expect(hide).toHaveBeenCalledTimes(1);
});

test("destroy detaches retained input listeners so they cannot schedule more work", () => {
  const filter = create(); const input = document.querySelector("#first #filter-search"); filter.destroy();
  input.value = "old"; input.dispatchEvent(new window.Event("input")); expect(vi.getTimerCount()).toBe(0);
});

test("clear filters cancels an outstanding search", () => {
  const filter = create(); filter.handleSearchInput("old"); filter.clearFilters(); vi.advanceTimersByTime(20);
  expect(filter.filters.search).toBe("");
});

test("explicit filter replacement cancels an outstanding search", () => {
  const filter = create(); filter.handleSearchInput("old"); filter.setFilters({ search: "new" }); vi.advanceTimersByTime(20);
  expect(filter.filters.search).toBe("new");
});

test("autocomplete selection cancels an outstanding typed search", () => {
  const filter = create(); filter.handleSearchInput("old"); filter.selectAutocompleteItem({ title: "selected" }); vi.advanceTimersByTime(20);
  expect(filter.filters.search).toBe("selected");
});

test("destroy releases the filter's URL manager", () => {
  const filter = create("#first", { enableURLSync: true }); const manager = filter.urlManager; const destroy = vi.spyOn(manager, "destroy");
  filter.destroy(); expect(destroy).toHaveBeenCalledTimes(1); expect(filter.urlManager).toBeNull();
});

test("URL manager teardown removes only its own popstate callback", () => {
  const first = new URLQueryManager(); const second = new URLQueryManager(); managers.push(first, second);
  const a = vi.spyOn(first, "syncFromURL"); const b = vi.spyOn(second, "syncFromURL"); const other = vi.fn(); window.addEventListener("popstate", other);
  first.destroy(); first.destroy(); window.dispatchEvent(new window.PopStateEvent("popstate"));
  expect(a).not.toHaveBeenCalled(); expect(b).toHaveBeenCalledTimes(1); expect(other).toHaveBeenCalledTimes(1); window.removeEventListener("popstate", other);
});

test("ordinary debounced search notifies once with its latest value", () => {
  const filter = create(); const changed = vi.fn(); filter.onFilterChange(changed);
  filter.handleSearchInput("first"); filter.handleSearchInput("last"); vi.advanceTimersByTime(20);
  expect(changed).toHaveBeenCalledTimes(1); expect(changed.mock.calls[0][0].search).toBe("last");
});


test("autocomplete rendering stays inside its own filter", () => {
  create(); const second = create("#second"); second.showAutocomplete([{ title: "Second only" }]);
  expect(document.querySelector("#first [id=autocomplete-dropdown]").textContent).toBe("");
  expect(document.querySelector("#second [id=autocomplete-dropdown]").textContent).toContain("Second only");
});

test("destroy releases listeners on retained autocomplete rows", () => {
  const filter = create(); filter.showAutocomplete([{ title: "retained" }]);
  const item = document.querySelector("#first .autocomplete-item"); const select = vi.spyOn(filter, "selectAutocompleteItem");
  filter.destroy(); item.click(); expect(select).not.toHaveBeenCalled();
});


test("replacing autocomplete releases the previous rows immediately", () => {
  const filter = create(); filter.showAutocomplete([{ title: "old" }]); const old = document.querySelector("#first .autocomplete-item");
  const previous = filter.autocompleteController; filter.showAutocomplete([{ title: "new" }]);
  const select = vi.spyOn(filter, "selectAutocompleteItem"); old.click();
  expect(previous.signal.aborted).toBe(true); expect(select).not.toHaveBeenCalled();
  document.querySelector("#first .autocomplete-item").click(); expect(select).toHaveBeenCalledWith({ title: "new" });
});
