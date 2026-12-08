import { afterEach, expect, test, vi } from "vitest";
vi.mock("@components/index.js", () => ({ SeatMap: {}, SeatLayoutCustomizer: {} }));
vi.mock("@/store/constants.js", () => ({ SYSTEM_TICKET_TYPE_IDS: ["standard"] }));
import { showtimeEditorMethods } from "../../../pages/admin/performances/showtimeEditor.js";
const page = { ...showtimeEditorMethods, ticketTypes: [{ id: "standard", name: "Standard" }, { id: "custom", name: "Custom" }] };
afterEach(() => { document.body.innerHTML = ""; });
test("one pricing section renders ticket controls without throwing", () => {
  document.body.innerHTML = page.renderPricingSections({ pricing: { sections: [{ section: "Orchestra", tier: "standard" }] } }, 0);
  expect(document.querySelectorAll(".section-price")).toHaveLength(2);
  expect(document.querySelector(".section-name").value).toBe("Orchestra");
});
test("multiple sections render each section and showtime identity", () => {
  document.body.innerHTML = page.renderPricingSections({ pricing: { sections: [{ section: "First" }, { section: "Second" }] } }, 3);
  expect([...document.querySelectorAll(".section-name")].map(input => [input.value, input.dataset.showtime, input.dataset.section])).toEqual([["First", "3", "0"], ["Second", "3", "1"]]);
});
test("empty sections retain the create-first-tier prompt", () => {
  document.body.innerHTML = page.renderPricingSections({}, 0);
  expect(document.body.textContent).toContain("Create First Price Tier"); expect(document.querySelectorAll(".section-price")).toHaveLength(0);
});
