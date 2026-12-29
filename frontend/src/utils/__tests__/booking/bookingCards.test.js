import { expect, test } from "vitest";
import { BookingCard } from "@components/booking/BookingCard.js";
import { BookingSummaryCard } from "@components/booking/BookingSummaryCard.js";

const asDom = (html) => {
  const container = document.createElement("div");
  container.innerHTML = html;
  expect(container.querySelector("[data-injected],script,img")).toBeNull();
  return container;
};
const text = "Recital & Co. <img data-injected src=x> \"Evening\"";
const id = "booking\" data-injected=\"yes";
const base = { id, performanceDate: "2026-12-20T19:30:00Z", performanceTitle: text,
  venue: text, venueName: text, bookingReference: text, status: "confirmed", amount: 50,
  bookingDate: "2026-12-01T12:00:00Z" };

test.each([
  { seats: ["stalls-a1", "stalls-a2"], ticketType: text },
  { seatTickets: [{ seatId: "stalls-a1", seatLabel: "A1", ticketTypeName: text },
    { seatId: "stalls-a2", seatLabel: "A2", ticketTypeName: text }] },
])("compact cards derive their seat count and preserve text for each booking format", (seats) => {
  const container = asDom(BookingCard.renderCompact({ ...base, ...seats }));
  expect(container.textContent).toContain("2 seats");
  expect(container.querySelector("h3").textContent).toBe(text);
  expect(container.textContent).toContain(text);
  const calendar = container.querySelector(".add-to-calendar-btn");
  expect(calendar.getAttribute("data-booking-id")).toBe(id);
  expect(calendar.getAttribute("data-title")).toBe(text);
  expect(calendar.getAttribute("data-venue")).toBe(text);
});

test("compact cards also render no-seat and single-seat controls", () => {
  expect(asDom(BookingCard.renderCompact(base)).textContent).toContain("0 seats");
  expect(asDom(BookingCard.renderCompact({ ...base, seats: "stalls-a1" })).textContent).toContain("1 seat");
});

test.each([{ venueName: text }, { venue: { name: text } }])("grid cards keep labels, title, venue and action identifiers inside their intended elements: %j", (venue) => {
  const container = asDom(BookingCard.renderGrid({ ...base,
    seatTickets: [{ seatId: "stalls-a1", seatLabel: text, ticketTypeName: "Adult" }] },
  { title: text, ...venue, date: base.performanceDate }));
  expect(container.querySelector("h3").textContent.trim()).toBe(text);
  expect(container.textContent).toContain(text);
  for (const action of container.querySelectorAll("[data-id]")) {expect(action.getAttribute("data-id")).toBe(id);}
  const calendar = container.querySelector(".add-to-calendar-btn");
  expect(calendar.getAttribute("data-title")).toBe(text);
  expect(calendar.getAttribute("data-venue")).toBe(text);
  expect(calendar.getAttribute("data-booking-id")).toBe(id);
});

test("detailed cards and ticket badges render caller text literally", () => {
  const container = asDom(BookingCard.renderDetailed({ ...base, seats: [], ticketType: text, amount: text }));
  expect(container.querySelector("h3").textContent).toBe(text);
  expect(container.textContent).toContain(`Booking Reference: ${text}`);
  expect(container.textContent).toContain(text);
  const badges = asDom(BookingCard.renderSeatsFromData({ seatTickets: [{ seatId: "stalls-a1", seatLabel: text, ticketTypeName: text }] }));
  expect(badges.textContent).toContain(text);
  asDom(BookingCard.renderSeats([text]));
});

test("booking summaries render title, venue and displayed prices literally", () => {
  const container = asDom(BookingSummaryCard.render({ title: text, venue: { name: text } },
    [text], { [text]: { price: text } }, text));
  expect(container.textContent).toContain(text);
  expect(container.textContent).toContain(`HKD ${text}`);
});
