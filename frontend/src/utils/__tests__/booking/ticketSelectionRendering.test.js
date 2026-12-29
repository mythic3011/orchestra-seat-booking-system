import { afterEach, expect, test, vi } from "vitest";
import $ from "jquery";
const { getAll } = vi.hoisted(() => ({ getAll: vi.fn() }));
vi.mock("@services/ticketTypeService.js", () => ({ ticketTypeService: { getAll } }));
import { bookingStepMethods } from "../../../pages/user/booking/steps.js";

afterEach(() => { document.body.innerHTML = ""; getAll.mockReset(); });

const render = async (type, sectionName = "Stalls", assigned = null) => {
  getAll.mockResolvedValue([type]);
  const page = {
    selectedSeats: ["stalls-a-1"],
    seatTicketTypes: assigned ? { "stalls-a-1": assigned } : {},
    getPricingSections: () => [{ sectionName, tier: "standard", rows: ["A"], basePrice: 200 }],
    calculateTotalPrice: () => assigned?.price ?? 0,
  };
  document.body.innerHTML = await bookingStepMethods.renderTicketSelection.call(page);
};

test("ticket names containing apostrophes preserve the complete assignment payload", async () => {
  const type = { id: "child", name: "Children's & Guests", description: "Under 12", discount: 0.5 };
  await render(type);
  const button = document.querySelector(".assign-ticket-btn");
  expect(JSON.parse(button.getAttribute("data-ticket"))).toEqual({
    ...type, price: 100, basePrice: 200, zone: "standard", zoneName: "Standard",
  });
  expect(button.getAttribute("data-seat")).toBe("stalls-a-1");
  expect($(button).data("ticket")).toEqual(JSON.parse(button.getAttribute("data-ticket")));
  expect(button.textContent).toContain(type.name);
});

test("ticket and section text remain literal without creating markup or extra attributes", async () => {
  const text = "<img data-injected src=x> & 'Guest' \"Balcony\"";
  const type = { id: text, name: text, description: text, discount: 1 };
  await render(type, text);
  expect(document.querySelector("[data-injected],img,script")).toBeNull();
  expect(document.body.textContent.split(text)).toHaveLength(4);
  expect(JSON.parse(document.querySelector(".assign-ticket-btn").getAttribute("data-ticket"))).toMatchObject(type);
});

test("assigned ticket names render literally and preserve their displayed price", async () => {
  const name = "<img data-injected src=x> & Child's";
  await render({ id: "adult", name: "Adult", discount: 1 }, "Stalls", { name, price: 100 });
  expect(document.querySelector("[data-injected],img,script")).toBeNull();
  expect(document.body.textContent).toContain(`${name} - HKD 100`);
  expect(document.querySelector(".change-ticket-btn").getAttribute("data-seat")).toBe("stalls-a-1");
});
