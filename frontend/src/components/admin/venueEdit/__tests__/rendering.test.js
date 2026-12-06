import { describe, expect, it } from "vitest";
import { venueLayoutTabMethods } from "../layout.js";
import { venueNumberingMethods } from "../numbering.js";
import { venuePricingMethods } from "../pricing.js";
import { venueActionMethods } from "../actions.js";

const form = {
  ...venueLayoutTabMethods,
  ...venueNumberingMethods,
  ...venuePricingMethods,
  ...venueActionMethods,
};

function parse(html) {
  const container = document.createElement("div");
  container.innerHTML = html;
  expect(container.querySelector("img,script,svg")).toBeNull();
  expect(container.querySelector("[onerror],[onload],[onfocus]")).toBeNull();
  return container;
}

describe("venue form renders data as text", () => {
  it.each([
    "\"><img src=x onerror=alert(1)>",
    "<svg onload=alert(1)>&'",
    "Main \"A\" & Balcony",
  ])("preserves section and pricing values: %s", (value) => {
    const section = parse(form.renderSectionCard({ name: value, startRow: value }, 0));
    expect(section.querySelector(".section-name").value).toBe(value);
    expect(section.querySelector(".section-start-row").value).toBe(value);
    const aisle = parse(form.renderAisleRow({ afterRow: value }, 0, 0));
    expect(aisle.querySelector(".aisle-after-row").value).toBe(value);
    const tier = parse(form.renderPriceTierRow({ name: value, seatRefs: [value] }, 0));
    expect(tier.querySelector("input").value).toBe(value);
    const zone = parse(form.renderPricingZoneRow.call(
      { ...form, formData: { layout: { sections: [{ name: value }] } } },
      { id: value, name: value }, 0,
    ));
    expect(zone.querySelector("option").value).toBe("vip");
    expect([...zone.querySelectorAll("option")].some((option) => option.value === value)).toBe(true);
  });

  it("escapes numbering previews, overrides, and feedback", () => {
    const value = "\"><img src=x onerror=alert(1)>";
    const section = { name: value, startRow: "A", seatsPerRow: 1, seatNumbering: { prefix: value } };
    const numbering = parse(form.renderSectionNumbering(section, 0));
    expect(numbering.textContent).toContain(value);
    const preview = parse(form.generateNumberingPreview(section, section.seatNumbering));
    expect(preview.textContent).toBe(`A${value}1`);
    const row = parse(form.renderRowConfigPanel(section, 0, value));
    expect(row.querySelector("[data-row-label]").getAttribute("data-row-label")).toBe(value);
    expect(parse(form.showError(value)).textContent).toContain(value);
    expect(parse(form.showSuccess(value)).textContent).toContain(value);
  });
});
