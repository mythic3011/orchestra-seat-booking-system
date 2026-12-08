import { expect, test } from "vitest";
import { buildSeatDetails } from "../../seatStatusCalculator.js";

const seatMap = { indexMap: { "stalls-a1": { sectionName: "Balcony", tier: "VIP" } } };

test.each([
  [[{ tier: "vip", basePrice: 25 }, { sectionName: "balcony", basePrice: 50 }], 25],
  [[{ sectionName: "balcony", basePrice: 50 }, { tier: "vip", basePrice: 25 }], 50],
  [[{ sectionName: "balcony", basePrice: "35.50" }, { sectionName: "BALCONY", basePrice: 90 }], 35.5],
  [[{ tier: "vip", basePrice: 20 }, { tier: "VIP", basePrice: 90 }], 20],
  [[{ sectionName: "Other", tier: "Other", basePrice: 90 }], 0],
])("preserves first-match ordering across names, tiers and duplicate rules: %j", (pricing, expected) => {
  expect(buildSeatDetails(seatMap, new Map(), pricing)["stalls-a1"].price).toBe(expected);
});

test("seat details use the same normalized status identity as booking claims", () => {
  const booking = { id: "fixture" };
  const seatTicket = { price: 25 };
  const status = { status: "booked", booking, seatTicket };
  const details = buildSeatDetails({ indexMap: { "STALLS-A1": { section: "Stalls" } } },
    new Map([["stalls-a1", status]]), []);
  expect(details["STALLS-A1"]).toMatchObject(status);
  expect(details["STALLS-A1"].booking).toBe(booking);
  expect(details["STALLS-A1"].seatTicket).toBe(seatTicket);
});

test("indexes each pricing rule once instead of searching every rule for every seat", () => {
  let nameReads = 0;
  let tierReads = 0;
  const prices = Array.from({ length: 64 }, (_, index) => ({
    get sectionName() { nameReads++; return `Section ${index}`; },
    get tier() { tierReads++; return `Tier ${index}`; },
    basePrice: index,
  }));
  const indexMap = Object.fromEntries(Array.from({ length: 2000 }, (_, index) =>
    [`stalls-a${index + 1}`, { sectionName: "SECTION 63", tier: "TIER 63" }]));
  const details = buildSeatDetails({ indexMap }, new Map(), prices);
  expect(Object.keys(details)).toHaveLength(2000);
  expect(details["stalls-a2000"].price).toBe(63);
  expect(nameReads).toBe(64);
  expect(tierReads).toBe(64);
});

test("rebuilds the pricing index on each call so edits are reflected", () => {
  const prices = [{ sectionName: "Balcony", basePrice: 25 }];
  expect(buildSeatDetails(seatMap, null, prices)["stalls-a1"].price).toBe(25);
  prices[0].basePrice = 40;
  expect(buildSeatDetails(seatMap, null, prices)["stalls-a1"].price).toBe(40);
  prices[0].sectionName = "Other";
  expect(buildSeatDetails(seatMap, null, prices)["stalls-a1"].price).toBe(0);
});

test("indexes legacy section names past missing pricing rows", () => {
  const prices = [null, { section: "Balcony", basePrice: 35 }, { tier: "VIP", basePrice: 70 }];
  expect(buildSeatDetails(seatMap, null, prices)["stalls-a1"].price).toBe(35);
});
