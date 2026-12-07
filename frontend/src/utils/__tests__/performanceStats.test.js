import { expect, test, vi } from "vitest";
vi.mock("@services/apiClient.js", () => ({ performanceAPI: {}, handleApiError: vi.fn() }));
import { performanceService } from "@services/performanceService.js";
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
