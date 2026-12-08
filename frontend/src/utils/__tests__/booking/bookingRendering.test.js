import { expect, test } from "vitest";
import { Avatar } from "@components/common/Avatar.js";
import { formatBookingTooltip } from "../../seatStatusCalculator.js";
import { SeatMapTooltip } from "../../ui/seatMapTooltip.js";

test("avatar quotes and punctuation stay inside their attributes", () => {
  const container = document.createElement("div");
  const src = "/uploads/profiles/Photo \"from recital\".jpg";
  const name = "Ada \"AJ\" & Co.";
  container.innerHTML = Avatar.render({ src, name });
  const image = container.querySelector("img");
  expect(image.getAttribute("src")).toBe(src);
  expect(image.getAttribute("alt")).toBe(name);
});

test("booking tooltip preserves customer and ticket text", () => {
  const container = document.createElement("div");
  const name = "Ada & Co. <Guest>";
  const ticket = "Adult <Balcony>";
  container.innerHTML = formatBookingTooltip(
    { customerName: name, bookingReference: "B-123" },
    { seatLabel: "A1", ticketTypeName: ticket, price: 25 },
    "booked",
  );
  expect(container.textContent).toContain(name);
  expect(container.textContent).toContain(ticket);
});

test("avatar names, IDs and CSS classes cannot break out into markup or attributes", () => {
  const container = document.createElement("div");
  const name = "<img data-injected src=x> & Guest";
  const userId = "user\" data-injected=\"yes";
  const className = "wide\" data-injected=\"yes";
  container.innerHTML = Avatar.render({ src: "photo\" data-injected=\"yes", name, userId, className, editable: true });
  expect(container.querySelector("[data-injected]")).toBeNull();
  expect(container.querySelectorAll("img")).toHaveLength(1);
  expect(container.querySelector("img").getAttribute("alt")).toBe(name);
  expect(container.querySelector("img").getAttribute("id")).toBe(`avatar-${userId}-img`);
  expect(container.querySelector("input").getAttribute("data-avatar-id")).toBe(`avatar-${userId}`);
  expect(container.querySelector("label").getAttribute("for")).toBe(`avatar-${userId}-upload`);
  expect(container.firstElementChild.getAttribute("class")).toContain(className);
  expect(container.querySelector("img").getAttribute("onerror")).not.toContain(userId);
});

test("every booking-tooltip text field is escaped without losing its content", () => {
  const text = "<img data-injected src=x> & \"Guest\"";
  const container = document.createElement("div");
  container.innerHTML = formatBookingTooltip(
    { userName: text, bookingReference: text, status: text },
    { seatLabel: text, ticketTypeName: text, price: 25 }, text,
  );
  expect(container.querySelector("[data-injected],img,script")).toBeNull();
  expect(container.textContent.split(text)).toHaveLength(6);
});

test("available and unavailable seat tooltips escape seat, section and tier text", () => {
  const text = "<img data-injected src=x> & \"Balcony\"";
  const tooltip = new SeatMapTooltip("escaping-fixture-tooltip");
  try {
    const container = document.createElement("div");
    container.innerHTML = tooltip.formatAvailableTooltip(text, text, 25, text);
    expect(container.querySelector("[data-injected],img,script")).toBeNull();
    expect(container.textContent).toContain(text.toUpperCase());
    expect(container.textContent.split(text)).toHaveLength(3);
    container.innerHTML = tooltip.formatUnavailableTooltip(text, "blocked");
    expect(container.querySelector("[data-injected],img,script")).toBeNull();
    expect(container.textContent).toContain(text.toUpperCase());
  } finally {
    tooltip.destroy();
  }
});
