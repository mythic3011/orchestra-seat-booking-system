// @vitest-environment node
import { Buffer } from "node:buffer";
import { expect, test } from "vitest";
import { generateICalendar } from "../../calendar.js";
import { CALENDAR_CONFIG } from "@config/config.js";

const base = { title: "Concert", startDate: "2027-01-01T12:00:00Z" };
const unfold = (content) => content.replace(/\r\n[ \t]/g, "");

test("all physical lines stay within 75 UTF-8 bytes, including URI, categories and organizer", () => {
  const content = generateICalendar({ ...base,
    title: "音樂會🎵".repeat(40), description: "Été音樂".repeat(50), location: "演奏廳".repeat(40),
    organizer: "演出團隊".repeat(40), categories: ["音樂".repeat(50)],
    url: `https://example.test/${"concert/".repeat(40)}`,
  });
  for (const line of content.split("\r\n")) { expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75); }
});

test("folding preserves an astral character that straddled the old UTF-16 boundary", () => {
  const title = "a".repeat(66) + "🎵" + "b".repeat(30);
  const wire = Buffer.from(generateICalendar({ ...base, title }), "utf8").toString("utf8");
  expect(unfold(wire)).toContain(`SUMMARY:${title}\r\n`);
  expect(wire).not.toContain("\ufffd");
});

test("organizer parameter quoting preserves commas, quotes, carets and formatted newlines", () => {
  const content = unfold(generateICalendar({ ...base, organizer: "Ada, \"AJ\"; Team: ^\r\nGuest" }));
  expect(content).toContain("ORGANIZER;CN=\"Ada, ^'AJ^'; Team: ^^^nGuest\":mailto:");
});

test.each(["https://example.test/\r\nBEGIN:VEVENT", "https://example.test/\nX-INJECTED:yes", "https://example.test/\u0000"])("URL content cannot inject calendar properties: %s", (url) => {
  expect(() => generateICalendar({ ...base, url })).toThrow(/URL/);
});

test("text normalizes CR, LF and CRLF without losing literal punctuation", () => {
  const content = unfold(generateICalendar({ ...base, title: "A\rB\nC\r\nD;E,F\\G" }));
  expect(content).toContain("SUMMARY:A\\nB\\nC\\nD\\;E\\,F\\\\G\r\n");
});

test("the final content line ends in CRLF", () => {
  expect(generateICalendar(base)).toMatch(/END:VCALENDAR\r\n$/);
});

test("ASCII content unfolds to its original text", () => {
  const title = "A long concert title ".repeat(20);
  expect(unfold(generateICalendar({ ...base, title }))).toContain(`SUMMARY:${title}\r\n`);
});

test.each([0, 15, 60])("an explicit %s-minute reminder is used by the calendar and configuration owner", (alarmMinutes) => {
  expect(generateICalendar({ ...base, alarmMinutes })).toContain(`TRIGGER:-PT${alarmMinutes}M\r\n`);
  expect(CALENDAR_CONFIG.getAlarmTrigger(alarmMinutes)).toBe(`-PT${alarmMinutes}M`);
});

test.each([-1, 1.5, Infinity, NaN, "15", null, Number.MAX_SAFE_INTEGER + 1])("invalid reminder input %s fails explicitly", (alarmMinutes) => {
  expect(() => generateICalendar({ ...base, alarmMinutes })).toThrow(/reminder/i);
});

test("disabled reminders do not emit alarms or evaluate unused reminder settings", () => {
  expect(generateICalendar({ ...base, alarm: false, alarmMinutes: -1 })).not.toContain("VALARM");
});

test.each([base.startDate, "2026-01-01T12:00:00Z"])("end date %s must be later than start", (endDate) => {
  expect(() => generateICalendar({ ...base, endDate })).toThrow(/endDate/);
});

test.each([null, "", undefined, "invalid"])("missing or invalid start date %s is rejected", (startDate) => {
  expect(() => generateICalendar({ ...base, startDate })).toThrow();
});

test("default event duration stays under the configuration owner's control", () => {
  const content = generateICalendar(base);
  expect(content).toContain("DTSTART:20270101T120000Z\r\n");
  expect(content).toContain("DTEND:20270101T140000Z\r\n");
});
