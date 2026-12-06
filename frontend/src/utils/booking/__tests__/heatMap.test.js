import { describe, it, expect } from "vitest";
import { HeatMapGenerator } from "../heatMap.js";

describe("heat map module", () => {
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
