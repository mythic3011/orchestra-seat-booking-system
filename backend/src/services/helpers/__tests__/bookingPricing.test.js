import { applyServerAuthoritativePricing } from "../bookingPricing.js";
import { BadRequestError } from "#utils/errors.js";
import { validateSeatTicketStructure } from "#utils/seatIdHelper.js";

const performance = { id: "perf-1" };
const priceFn = (seatId) => ({ "orchestra-a1": 120, "orchestra-a2": 80 }[seatId]);

describe("applyServerAuthoritativePricing (T4)", () => {
  it("persists server prices when the client omits price and amount", () => {
    const seats = [
      { seatId: "orchestra-a1", seatLabel: "A1", ticketTypeId: "adult", ticketTypeName: "Adult" },
      { seatId: "orchestra-a2", seatLabel: "A2", ticketTypeId: "adult", ticketTypeName: "Adult" },
    ];
    expect(validateSeatTicketStructure(seats, { allowMissingPrice: true })).toBe(true);
    const result = applyServerAuthoritativePricing(
      seats,
      performance,
      undefined,
      priceFn
    );

    expect(result.totalAmount).toBe(200);
    expect(result.seatTickets.map((t) => t.price)).toEqual([120, 80]);
  });

  it("accepts a client amount that matches the server total", () => {
    const result = applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1", price: 120 }, { seatId: "orchestra-a2", price: 80 }],
      performance,
      200,
      priceFn
    );
    expect(result.totalAmount).toBe(200);
  });

  it.each(["1.00", "1.02"])("accepts ticket prices one cent from the server price (%s)", (price) => {
    const result = applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1", price }], performance, undefined, () => 1.01
    );
    expect(result.seatTickets[0].price).toBe(1.01);
  });

  it.each(["1.00", "1.02"])("accepts amounts one cent from the summed server total (%s)", (amount) => {
    const result = applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1" }, { seatId: "orchestra-a2" }],
      performance,
      amount,
      (seatId) => (seatId === "orchestra-a1" ? 0.35 : 0.66)
    );
    expect(result.totalAmount).toBe(1.01);
  });

  it.each(["0.9999", "1.0201"])("rejects values even slightly outside one cent (%s)", (amount) => {
    expect(() => applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1", price: amount }], performance, undefined, () => 1.01
    )).toThrow(/Ticket price does not match/);
    expect(() => applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1" }], performance, amount, () => 1.01
    )).toThrow(/Total amount mismatch/);
  });

  it("accepts decimal strings from numeric price sources and stores numeric prices", () => {
    const result = applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1", price: "120.00" }],
      performance,
      "120.00",
      () => "120.00"
    );
    expect(result.totalAmount).toBe(120);
    expect(result.seatTickets[0].price).toBe(120);
  });

  it("rejects non-numeric client prices and totals", () => {
    expect(() => applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1", price: "not-a-price" }], performance, 120, priceFn
    )).toThrow(/Invalid ticket price/);
    expect(() => applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1" }], performance, "not-a-total", priceFn
    )).toThrow(/Invalid booking amount/);
  });

  it("accepts the largest amount representable by the booking columns", () => {
    const result = applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1" }], performance, undefined, () => "99999999.99"
    );
    expect(result.totalAmount).toBe(99999999.99);
  });

  it.each([100000000, 1e308])("rejects an unstorable ticket quote (%s)", (price) => {
    expect(() => applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1" }], performance, undefined, () => price
    )).toThrow(/Booking amount exceeds the supported maximum/);
  });

  it("rejects an unstorable sum even when each ticket fits", () => {
    expect(() => applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1" }, { seatId: "orchestra-a2" }],
      performance,
      undefined,
      () => 50000000
    )).toThrow(/Booking amount exceeds the supported maximum/);
  });

  it.each([1e308, "invalid", 0.001])("rejects an unrepresentable base price (%s)", (basePrice) => {
    expect(() => applyServerAuthoritativePricing(
      [{ seatId: "orchestra-a1" }], performance, undefined, () => ({ price: 1, basePrice })
    )).toThrow(/Unable to price seat/);
  });

  it("rejects client ticket prices that undershoot the server price", () => {
    expect(() =>
      applyServerAuthoritativePricing(
        [{ seatId: "orchestra-a1", price: 1 }, { seatId: "orchestra-a2", price: 1 }],
        performance,
        2,
        priceFn
      )
    ).toThrow(BadRequestError);
  });

  it("rejects a client amount that undershoots the server total", () => {
    expect(() =>
      applyServerAuthoritativePricing(
        [{ seatId: "orchestra-a1" }, { seatId: "orchestra-a2" }],
        performance,
        2,
        priceFn
      )
    ).toThrow(/Total amount mismatch/);
  });
});
