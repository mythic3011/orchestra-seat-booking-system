import { expect, test } from "vitest";
import { seatMapGenerator as generator } from "../seatMapGenerator.js";
for (const method of ["generateLayoutSeatsHTML", "generateVirtualizedSeatsHTML"]) {
  test(`${method} preserves cumulative aisle coordinates`, () => {
    const section = { name: "Main", rows: 0, seatsPerRow: 12 };
    const layout = { x: 40, y: 120, width: 400, height: 100, seatSize: 18, spacingX: 28, rowSpacing: 32, aislePattern: [3, 5, 4], verticalAisleWidths: [10, 20], horizontalAisles: [] };
    document.body.innerHTML = `<svg>${generator[method]({ sections: [section] }, [layout], {}, [], true)}</svg>`;
    const aisles = document.querySelectorAll("[data-aisle-type=\"vertical\"]");
    expect([...aisles].map(el => Number(el.getAttribute("x")))).toEqual([133, 278]);
    expect([...aisles].map(el => Number(el.getAttribute("width")))).toEqual([10, 20]);
    expect([...aisles].map(el => el.dataset.aisleIndex)).toEqual(["0", "1"]);
  });
  test(`${method} visits aisle pattern entries a linear number of times`, () => {
    const count = 256; let reads = 0;
    const pattern = new Proxy(Array(count + 1).fill(1), { get(target, key, receiver) {
      if (/^\d+$/.test(String(key))) { reads++; }
      return Reflect.get(target, key, receiver);
    } });
    const section = { name: "Main", rows: 0, seatsPerRow: count + 1 };
    const layout = { x: 40, y: 120, width: 10000, height: 100, seatSize: 18, spacingX: 28, rowSpacing: 32, aislePattern: pattern, verticalAisleWidths: Array(count).fill(10), horizontalAisles: [] };
    const html = generator[method]({ sections: [section] }, [layout], {}, [], true);
    expect(html.match(/data-aisle-type="vertical"/g)).toHaveLength(count);
    expect(reads).toBeLessThanOrEqual(count * 2);
  });
}
