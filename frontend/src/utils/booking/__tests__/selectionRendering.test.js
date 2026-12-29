import { expect, test } from "vitest";
import { seatMapGenerator as generator } from "../seatMapGenerator.js";
const layout = { sections: [{ name: "Main", rows: 2, seatsPerRow: 3 }] };
const renderers = [
  ["layout", selected => generator.generateLayoutSeatsHTML(layout, generator.calculateLayoutDimensions(layout).sectionLayouts, {}, selected, true)],
  ["virtualized", selected => generator.generateVirtualizedSeatsHTML(layout, generator.calculateLayoutDimensions(layout).sectionLayouts, {}, selected, true)],
  ["legacy", selected => generator.generateSeatsHTML(2, 3, {}, selected, null, 18, 8, 40, 40, true)],
];
for (const [name, render] of renderers) {
  test(`${name} indexes selected IDs once rather than rescanning per seat`, () => {
    const size = 1000; let reads = 0;
    const selected = new Proxy(Array.from({ length: size }, (_, i) => `missing-${i}`), { get(target, key, receiver) {
      if (/^\d+$/.test(String(key))) { reads++; }
      return Reflect.get(target, key, receiver);
    } });
    const html = render(selected); expect(html).toContain("A1"); expect(reads).toBeLessThanOrEqual(size * 2);
  });
  test(`${name} preserves selected styling, aliases, duplicates and source input`, () => {
    const selected = Object.freeze(name === "legacy" ? ["A1", "B2", "B2"] : ["main-a1", "B2", "B2"]);
    document.body.innerHTML = `<svg>${render(selected)}</svg>`;
    const marked = [...document.querySelectorAll("g[data-seat-id]")].filter(el => el.querySelector("rect").getAttribute("stroke") === "rgb(202, 138, 4)");
    expect(marked.map(el => el.dataset.seatId)).toEqual(["A1", "B2"]); expect(selected).toHaveLength(3);
    document.body.innerHTML = "";
  });
}

test("sectioned renderers keep distinct occupied colors and omit an unknown price", () => {
  const details = {
    "main-a1": { status: "blocked", price: { valueOf() { return 1; } } },
    "main-a2": { status: "booked", price: "80" },
    "main-a3": { status: "reserved" },
  };
  const layout = { sections: [{ name: "Main", rows: 1, seatsPerRow: 3 }] };
  const dimensions = generator.calculateLayoutDimensions(layout).sectionLayouts;
  for (const render of [
    () => generator.generateLayoutSeatsHTML(layout, dimensions, details, [], true),
    () => generator.generateVirtualizedSeatsHTML(layout, dimensions, details, [], true),
  ]) {
    document.body.innerHTML = `<svg>${render()}</svg>`;
    const fill = id => document.querySelector(`[data-seat-id="${id}"] rect`).getAttribute("fill");
    expect(fill("A1")).toBe("rgb(239, 68, 68)");
    expect(fill("A2")).toBe("rgb(55, 65, 81)");
    expect(fill("A3")).toBe("rgb(245, 158, 11)");
    expect(document.querySelector("[data-seat-id=\"A1\"]").getAttribute("data-price")).toBe("");
    expect(document.querySelector("[data-seat-id=\"A2\"]").getAttribute("data-price")).toBe("80");
    document.body.innerHTML = "";
  }
});
