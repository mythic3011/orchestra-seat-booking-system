import { afterEach, beforeEach, expect, test } from "vitest";
import { PerformanceFilter } from "@components/PerformanceFilter.js";
let filter;
beforeEach(() => { document.body.innerHTML = "<div id=filters></div>"; });
afterEach(() => { filter?.destroy(); window.history.replaceState({}, "", "/"); document.body.innerHTML = ""; });

test.each(["search", "dateFrom", "dateTo"])("URL %s cannot break out of its input attribute", key => {
  const payload = "\" data-injected=\"yes\"><img data-injected src=x>";
  window.history.replaceState({}, "", `/?${new URLSearchParams({ [key]: payload })}`);
  filter = new PerformanceFilter("#filters"); filter.render();
  expect(document.querySelector("[data-injected]")).toBeNull();
  const id = { search: "filter-search", dateFrom: "filter-date-from", dateTo: "filter-date-to" }[key];
  expect(document.getElementById(id).getAttribute("value")).toBe(payload);
});

test("venue IDs and names stay within option boundaries", () => {
  const id = "\" data-injected=\"yes"; const name = "<img data-injected src=x> & Hall";
  filter = new PerformanceFilter("#filters", { enableURLSync: false, venues: [{ id, name }] }); filter.render();
  expect(document.querySelector("[data-injected]")).toBeNull();
  const option = document.querySelectorAll("#filter-venue option")[1];
  expect(option.value).toBe(id); expect(option.textContent.trim()).toBe(name);
});

test("ordinary search punctuation and autocomplete text round trip", () => {
  filter = new PerformanceFilter("#filters", { enableURLSync: false }); filter.filters.search = "Music & \"Strings\""; filter.render();
  expect(document.getElementById("filter-search").value).toBe("Music & \"Strings\"");
  filter.showAutocomplete([{ title: "<b>Music</b>", composer: "A & B", venue: { name: "Hall" } }]);
  expect(document.querySelector("#autocomplete-dropdown b")).toBeNull();
  expect(document.getElementById("autocomplete-dropdown").textContent).toContain("<b>Music</b>");
});
