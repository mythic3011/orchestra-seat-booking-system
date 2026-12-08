import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { downloadICalendar, downloadBookingCalendar, generateBookingCalendar } from "../../calendar.js";
import { fileHandler } from "../../core/fileHandler.js";

const date = "2027-01-01T12:00:00Z";
const event = { title: "Concert", startDate: date };
const booking = { id: "b1", performanceTitle: "Concert", performanceDate: date, seats: ["stalls-a1"] };
let urls;

beforeEach(() => {
  vi.useFakeTimers();
  urls = { createObjectURL: vi.fn(() => "blob:calendar-fixture"), revokeObjectURL: vi.fn() };
  vi.stubGlobal("URL", urls);
});

afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

test.each([
  ["generic", () => downloadICalendar(event, "concert.ics")],
  ["booking", () => downloadBookingCalendar(booking)],
])("%s download releases its link and URL even when clicking fails", (_name, download) => {
  const failure = new Error("fixture click failure");
  vi.spyOn(window.HTMLAnchorElement.prototype, "click").mockImplementation(() => { throw failure; });
  expect(download).toThrow(failure);
  expect(document.querySelector("a[download]")).toBeNull();
  vi.runAllTimers();
  expect(urls.revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:calendar-fixture");
});

test("calendar paths pass generated content, filenames and MIME type to the shared text-download owner", () => {
  const output = vi.spyOn(fileHandler, "downloadText").mockImplementation(() => {});
  downloadICalendar(event, "concert.ics");
  downloadBookingCalendar(booking);
  expect(output).toHaveBeenCalledTimes(2);
  for (const [content, filename, mime] of output.mock.calls) {
    expect(content).toContain("DTSTART:20270101T120000Z\r\n");
    expect(content).toContain("SUMMARY:Concert\r\n");
    expect(filename).toMatch(/\.ics$/);
    expect(mime).toBe("text/calendar;charset=utf-8");
  }
  expect(output.mock.calls[0][1]).toBe("concert.ics");
  expect(output.mock.calls[1][1]).toBe("wom-concert-2027-01-01.ics");
});

test("shared blob output cleans up if the click removes its own link", () => {
  vi.spyOn(window.HTMLAnchorElement.prototype, "click").mockImplementation(function () { this.remove(); });
  expect(() => fileHandler.downloadBlob(new Blob(["fixture"]), "fixture.txt")).not.toThrow();
  vi.runAllTimers();
  expect(urls.revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:calendar-fixture");
});

test("shared blob output creates one download and revokes its URL after dispatch", () => {
  const click = vi.spyOn(window.HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  fileHandler.downloadBlob(new Blob(["fixture"]), "fixture.txt");
  expect(click).toHaveBeenCalledTimes(1);
  expect(document.querySelector("a[download]")).toBeNull();
  expect(urls.revokeObjectURL).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(urls.revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:calendar-fixture");
});

test.each([
  { seatTickets: [{ seatId: "stalls-a1", seatLabel: "A1", ticketTypeName: "Adult", price: 25 }] },
  { seatTicketTypes: { "stalls-a1": { name: "Adult", price: 25 } } },
  { seats: [{ fullId: "stalls-a1", displayLabel: "A1" }] },
])("booking calendar uses shared display labels for a supported ticket representation", (tickets) => {
  const content = generateBookingCalendar({ ...booking, seats: undefined, ...tickets }).replace(/\r\n[ \t]/g, "");
  expect(content).toContain("Seats: A1");
  expect(content).not.toContain("Seats: stalls-a1");
});
