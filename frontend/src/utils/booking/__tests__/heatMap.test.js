import { describe, it, expect } from "vitest";
import { HeatMapGenerator } from "../heatMap.js";

describe("heat map module", () => {
  it("preserves price and reserved-only revenue normalization across sections", () => {
    const generator = new HeatMapGenerator();
    const seats = { A1: { status: "reserved", sectionIndex: 0 }, A2: { status: "available", sectionIndex: 1 },
      A3: { status: "reserved", sectionIndex: 1 }, A4: { status: "available" } };
    const sections = [{ prices: { adult: 100, child: 50 } }, { prices: { adult: 200, child: 100 } }];
    expect(generator.calculatePriceScores(seats, sections)).toEqual({ A1: 0.5, A2: 1, A3: 1, A4: 0 });
    expect(generator.calculateRevenueScores(seats, sections)).toEqual({ A1: 0.5, A2: 0, A3: 1, A4: 0 });
  });

  it.each(["calculatePriceScores", "calculateRevenueScores"])("bounds section-price reads in %s", (method) => {
    let reads = 0;
    const prices = { get adult() { reads++; return 100; }, get child() { reads++; return 50; } };
    const seats = Object.fromEntries(Array.from({ length: 2_000 }, (_, i) => [`A${i}`, { status: "reserved", sectionIndex: 0 }]));
    const scores = new HeatMapGenerator()[method](seats, [{ prices }]);
    expect(scores.A0).toBe(1);
    expect(scores.A1999).toBe(1);
    expect(reads).toBe(2);
  });

  it("normalizes large seat sets without spreading them into function arguments", () => {
    const seats = Object.fromEntries(Array.from({ length: 150_000 }, (_, i) => [`A${i}`, { sectionIndex: 0 }]));
    const scores = new HeatMapGenerator().calculatePriceScores(seats, [{ prices: { adult: 100 } }]);
    expect(Object.keys(scores)).toHaveLength(150_000);
    expect(scores.A149999).toBe(1);
  });

  it.each(["Availability", "Pricing", "Revenue"])("imports and renders a %s map", (mode) => {
    const generator = new HeatMapGenerator();
    const seats = { A1: { status: "reserved", sectionIndex: 0 }, A2: { status: "available", sectionIndex: 0 } };
    const layout = { rows: 1, seatsPerRow: 2 };
    const pricing = [{ prices: { adult: 100, child: 50 } }];
    const html = mode === "Availability" ? generator.generateAvailabilityHeatMap(seats, layout)
      : generator[`generate${mode}HeatMap`](seats, pricing, layout);
    document.body.innerHTML = html;
    expect(document.querySelectorAll(".heat-seat")).toHaveLength(2);
    expect(document.querySelector("h3").textContent).toContain(mode === "Revenue" ? "Revenue Potential" : mode);
    expect(html).not.toContain("NaN");
  });
});
