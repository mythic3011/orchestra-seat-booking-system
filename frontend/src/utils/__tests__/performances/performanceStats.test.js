import { expect, test, vi } from "vitest";
vi.mock("@services/apiClient.js", () => ({ performanceAPI: {}, handleApiError: vi.fn() }));
import { performanceService } from "@services/performanceService.js";
import { sectionFirstPrice } from "@utils/catalogPrice.js";
import { PerformanceCard } from "@components/booking/PerformanceCard.js";
const count = 1000000;

test("large catalogues calculate price bounds without spreading arguments", () => {
  const data = Array(count).fill({ price: 20, status: "on_sale" }); data[0] = { price: 5, status: "sold_out" };
  expect(performanceService.getPerformanceStats(data)).toMatchObject({ total: count, onSale: count - 1, soldOut: 1, priceRange: { min: 5, max: 20 } });
});

test("large ticket-type collections calculate their minimum without argument limits", () => {
  const ticketTypes = Array(count).fill({ price: 20 }); ticketTypes[count - 1] = { price: 5 };
  expect(performanceService.getPerformanceStats([{ ticketTypes }]).priceRange).toMatchObject({ min: 5, max: 5 });
});

test("large pricing-section collections calculate their minimum without argument limits", () => {
  const pricingSections = Array(count).fill({ basePrice: 20 }); pricingSections[count - 1] = { basePrice: 5 };
  expect(performanceService.getPerformanceStats([{ pricingSections }]).priceRange).toMatchObject({ min: 5, max: 5 });
});

test("price sources retain their existing precedence and numeric-string support", () => {
  const data = [
    { ticketTypes: [{ price: 120 }, { basePrice: 80 }], pricingSections: [{ basePrice: 10 }], price: 2 },
    { ticketTypes: [{ price: 0 }, { price: -1 }], pricingSections: [{ basePrice: 35 }, { price: 25 }] },
    { price: "45", basePrice: 1 },
  ];
  expect(performanceService.getPerformanceStats(data).priceRange).toEqual({ min: 25, max: 80, display: "HKD 25 - 80" });
});

test("status counts retain both supported status locations and legacy upcoming behavior", () => {
  const data = [{ status: "on_sale" }, { ticketingInfo: { status: "sold_out" } }, {}, { status: "upcoming" }, { status: "on_sale", ticketingInfo: { status: "sold_out" } }];
  expect(performanceService.getPerformanceStats(data)).toMatchObject({ total: 5, onSale: 2, soldOut: 2, upcoming: 2 });
  expect(performanceService.getOnSale(data)).toEqual([data[0], data[4]]);
  expect(performanceService.getSoldOut(data)).toEqual([data[1], data[4]]);
});

test("empty and nonpositive-price collections retain the TBA display", () => {
  for (const data of [[], [{ price: 0 }, { price: -2 }, {}]]) {
    expect(performanceService.getPerformanceStats(data).priceRange).toEqual({ min: 0, max: 0, display: "Price TBA" });
  }
});

test("public price summaries tolerate empty legacy rows", () => {
  const performance = {
    ticketTypes: [null, { basePrice: "80" }],
    pricingSections: [null, { price: "60" }],
  };
  expect(performanceService.getPerformanceStats([performance]).priceRange.min).toBe(80);
  expect(PerformanceCard.getMinPrice(performance)).toBe(60);
  expect(performanceService.getPerformanceStats([{ ...performance, ticketTypes: [null] }]).priceRange.min).toBe(60);
});

test("catalog price summaries reject non-scalar and non-finite values", () => {
  const valued = { valueOf() { return 1; } };
  const performance = {
    ticketTypes: [{ price: true }, { basePrice: [2] }, { price: "Infinity" }, { basePrice: valued }, { price: "80.00" }],
    pricingSections: [{ basePrice: "60.00" }],
  };
  expect(performanceService.getPerformanceStats([performance]).priceRange.min).toBe(80);
  expect(performanceService.getPerformanceStats([{ price: valued }]).priceRange).toEqual({ min: 0, max: 0, display: "Price TBA" });
  expect(PerformanceCard.getMinPrice(performance)).toBe(60);
  expect(PerformanceCard.getMinPrice({ price: "Infinity" })).toBeNull();
  expect(PerformanceCard.getMinPrice({ price: valued })).toBeNull();
});

test("both public card layouts display unknown prices as TBA", () => {
  const performance = { id: 1, title: "Evening Concert", date: "2026-12-08" };
  for (const render of [PerformanceCard.renderGridCard, PerformanceCard.renderListCard]) {
    const html = render.call(PerformanceCard, performance);
    expect(html).toContain("Price TBA");
    expect(html).not.toContain("HKD 0");
  }
});

test("card price lookup does not spread large catalogs into function arguments", () => {
  const pricingSections = Array(count).fill({ basePrice: 20 });
  pricingSections[count - 1] = { price: 5 };
  expect(PerformanceCard.getMinPrice({ pricingSections })).toBe(5);
});

test("dashboard prices keep section precedence and skip empty or non-scalar rows", () => {
  const pricingSections = Array(count).fill({ basePrice: 30 });
  pricingSections[0] = null;
  pricingSections[count - 1] = { price: 5 };
  const performance = { pricingSections, ticketTypes: [{ price: 1 }, { basePrice: { valueOf() { return 2; } } }] };
  expect(sectionFirstPrice(performance)).toBe(5);
  expect(sectionFirstPrice({ ticketTypes: [null, { price: "Infinity" }, { basePrice: "15" }] })).toBe(15);
  expect(sectionFirstPrice({ price: { valueOf() { return 9; } } })).toBeNull();
});
