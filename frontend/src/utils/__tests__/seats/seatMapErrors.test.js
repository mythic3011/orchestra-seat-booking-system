import { afterEach, expect, test, vi } from "vitest";
import { seatMapMethods } from "@pages/admin/performanceDetails/seatMap.js";
import { detailsChromeMethods } from "@components/admin/performanceDetailsView/chrome.js";
import { detailsBookingMethods } from "@components/admin/performanceDetailsView/bookings.js";

const renderers = [
  ["page", seatMapMethods],
  ["component", { ...detailsChromeMethods, ...detailsBookingMethods }],
];

afterEach(() => { document.body.innerHTML = ""; });

test.each(renderers)("%s error message stays literal and retry resets the failed load", (_name, methods) => {
  document.body.innerHTML = "<div id=\"seat-map-content\"></div>";
  const context = { ...methods, _bookingsLoaded: true, _bookingsData: [1], _bookingsError: "failure", loadBookingData: vi.fn() };
  const message = "<img src=x data-injected onerror=\"alert(1)\"> & \"Unavailable\"";
  context.renderSeatMapError(message);
  expect(document.querySelector("[data-injected],img,script")).toBeNull();
  expect(document.getElementById("seat-map-content").textContent).toContain(message);
  document.getElementById("retry-booking-load").click();
  expect(context.loadBookingData).toHaveBeenCalledTimes(1);
  expect(context._bookingsLoaded).toBe(false);
  expect(context._bookingsData).toBeNull();
  expect(context._bookingsError).toBeNull();
});

test.each(renderers)("%s error display keeps the default message", (_name, methods) => {
  document.body.innerHTML = "<div id=\"seat-map-content\"></div>";
  methods.renderSeatMapError.call({ ...methods }, "");
  expect(document.getElementById("seat-map-content").textContent).toContain("An error occurred while fetching booking information.");
  expect(document.querySelectorAll("#retry-booking-load")).toHaveLength(1);
});

test.each(renderers)("%s error display tolerates an unmounted container", (_name, methods) => {
  expect(() => methods.renderSeatMapError.call({ ...methods }, "failure")).not.toThrow();
});
