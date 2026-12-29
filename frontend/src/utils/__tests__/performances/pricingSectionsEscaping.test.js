import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { dialog } = vi.hoisted(() => ({ dialog: vi.fn() }));
vi.mock("@components/index.js", () => ({ SeatMap: {}, SeatLayoutCustomizer: {} }));
vi.mock("@/store/constants.js", () => ({ SYSTEM_TICKET_TYPE_IDS: [] }));
vi.mock("sweetalert2", () => ({ default: { fire: dialog } }));
import { showtimeEditorMethods } from "../../../pages/admin/performances/showtimeEditor.js";
const render = section => {
  const page = { ...showtimeEditorMethods, ticketTypes: [{ id: "standard", name: "Standard" }] };
  document.body.innerHTML = page.renderPricingSections({ pricing: { sections: [section] } }, 0);
};
const attributePayload = "\" data-injected=\"yes\"><img data-probe=\"x\" src=x><input value=\"";
beforeEach(() => { dialog.mockReset().mockResolvedValue({ isConfirmed: false }); });
afterEach(() => { document.body.innerHTML = ""; });
for (const [name, section, selector] of [
  ["section name", { section: attributePayload }, ".section-name"],
  ["base price", { section: "Normal", basePrice: attributePayload }, ".section-base-price"],
  ["ticket price", { section: "Normal", prices: { Standard: attributePayload } }, ".section-price"],
]) {
  test(`${name} stays inside its original value attribute`, () => {
    render(section);
    expect(document.querySelector("[data-probe]")).toBeNull();
    const input = document.querySelector(selector);
    expect(input.hasAttribute("data-injected")).toBe(false);
    expect(input.getAttribute("value")).toBe(attributePayload);
  });
}
for (const field of ["section", "tier", "basePrice"]) {
  test(`remove confirmation renders ${field} as literal text`, () => {
    const payload = "<img data-probe=\"x\" src=x> & \"quoted\"";
    const page = { ...showtimeEditorMethods, showtimes: [{ pricing: { sections: [{ section: "Normal", [field]: payload }] } }] };
    page.removePricingSection(0, 0); document.body.innerHTML = dialog.mock.calls[0][0].html;
    expect(document.querySelector("[data-probe]")).toBeNull(); expect(document.body.textContent).toContain(payload);
  });
}
test("ordinary punctuation and numeric prices retain their original displayed values", () => {
  const name = "Balcony \"A\" & O'Brien <East>"; render({ section: name, basePrice: 150, prices: { Standard: 75 } });
  expect(document.querySelector(".section-name").value).toBe(name);
  expect(document.querySelector(".section-base-price").value).toBe("150"); expect(document.querySelector(".section-price").value).toBe("75");
});

test("cancelling removal preserves the original section data", async () => {
  const section = { section: "Balcony", tier: "premium", basePrice: 100 };
  const page = { ...showtimeEditorMethods, showtimes: [{ pricing: { sections: [section] } }], renderShowtimes: vi.fn() };
  page.removePricingSection(0, 0); await Promise.resolve();
  expect(page.showtimes[0].pricing.sections).toEqual([section]); expect(page.renderShowtimes).not.toHaveBeenCalled();
});
