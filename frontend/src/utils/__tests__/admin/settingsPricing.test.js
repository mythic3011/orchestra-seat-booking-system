import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { fire, getById, report } = vi.hoisted(() => ({ fire: vi.fn(), getById: vi.fn(), report: vi.fn() }));
vi.mock("sweetalert2", () => ({ default: { fire, showValidationMessage: vi.fn() } }));
vi.mock("@services/apiClient.js", () => ({ ticketTypeAPI: { getById }, handleApiError: report }));
vi.mock("@/store/constants.js", () => ({ constants: {}, SYSTEM_TICKET_TYPE_IDS: [] }));
import settings from "../../../pages/admin/SettingsPage.js";
let value;
let inspect;
beforeEach(() => {
  report.mockReset(); getById.mockReset(); inspect = () => {}; value = undefined;
  fire.mockReset().mockImplementation(async options => {
    document.body.innerHTML = options.html; options.didOpen?.(); inspect(); value = options.preConfirm(); return { isConfirmed: false };
  });
});
afterEach(() => { document.body.innerHTML = ""; });
const open = async discount => {
  getById.mockResolvedValue({ success: true, data: { ticketType: { id: "sample", name: "Sample", discount } } });
  await settings.showTicketTypeModal("sample"); expect(report).not.toHaveBeenCalled();
};
const select = unit => { const element = document.getElementById("pricingType"); element.value = unit; element.dispatchEvent(new window.Event("change")); };
test("unchanged markup opens in percentage units and retains its multiplier", async () => {
  inspect = () => { expect(document.getElementById("pricingType").value).toBe("percentage"); expect(Number(document.getElementById("typeDiscount").value)).toBe(150); };
  await open("1.50"); expect(value.discount).toBe(1.5);
});
test("numeric zero remains a free ticket in the edit form", async () => { await open(0); expect(value.discount).toBe(0); });
test("switching units converts the currently edited amount in both directions", async () => {
  inspect = () => {
    select("percentage"); expect(Number(document.getElementById("typeDiscount").value)).toBe(100);
    document.getElementById("typeDiscount").value = "25"; select("multiplier"); expect(Number(document.getElementById("typeDiscount").value)).toBe(0.25);
    select("percentage"); expect(Number(document.getElementById("typeDiscount").value)).toBe(25);
  };
  await open(1); expect(value.discount).toBe(0.25);
});
test("markup edits survive a round trip through multiplier units", async () => {
  inspect = () => {
    select("multiplier"); expect(Number(document.getElementById("typeDiscount").value)).toBe(1.5);
    document.getElementById("typeDiscount").value = "0.8"; select("percentage"); expect(Number(document.getElementById("typeDiscount").value)).toBe(80);
  };
  await open(1.5); expect(value.discount).toBe(0.8);
});
test("ordinary discount multipliers retain their existing value", async () => { await open("0.50"); expect(value.discount).toBe(0.5); });
test("numeric zero renders as 100 percent off rather than full price", () => {
  document.body.innerHTML = settings.renderTicketTypeCard({ id: "free", name: "Free", discount: 0 }, 0, false);
  expect(document.body.textContent).toContain("100% off"); expect(document.body.textContent).not.toContain("Full Price");
});

test("repeated changes with the same unit do not reconvert the amount", async () => {
  inspect = () => { select("percentage"); select("percentage"); expect(Number(document.getElementById("typeDiscount").value)).toBe(50); };
  await open(0.5); expect(value.discount).toBe(0.5);
});
test("empty input stays empty while changing units", async () => {
  inspect = () => { document.getElementById("typeDiscount").value = ""; select("percentage"); expect(document.getElementById("typeDiscount").value).toBe(""); };
  await open(0.5); expect(value).toBe(false);
});
