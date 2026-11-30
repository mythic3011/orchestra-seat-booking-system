import { describe, expect, it } from "vitest";
import { seatMapGenerator } from "../seatMapGenerator.js";

describe("seat map layout labels", () => {
  it("renders section and aisle labels as escaped SVG text and attributes", () => {
    const html = seatMapGenerator.generateFromLayout({
      sections: [{
        name: "Main \"A\" & Side",
        rows: 1,
        seatsPerRow: 1,
        aisles: [{ type: "horizontal", position: 0, label: "Rear & aisle" }],
      }],
    }, {}, [], true, { enableVirtualization: false });

    expect(html).toContain("Main &quot;A&quot; &amp; Side");
    expect(html).toContain("Rear &amp; aisle");
    expect(html).toContain("data-zone=\"Main &quot;A&quot; &amp; Side\"");
    expect(html).toContain("data-full-id=\"main-a-side-a1\"");
  });
});
