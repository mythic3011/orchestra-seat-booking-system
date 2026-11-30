import { describe, expect, it } from "vitest";
import { escapeCsvCell } from "../csvUtils.js";

describe("escapeCsvCell", () => {
  it("quotes cells and doubles embedded quotes", () => {
    expect(escapeCsvCell("A \"quote\", value")).toBe("\"A \"\"quote\"\", value\"");
  });

  it.each(["=1+1", "+SUM(A1:A2)", "-2+3", "@SUM(A1)", "  =1+1", "\t=1+1", "\ntext"])(
    "prefixes formula-like or control-prefixed cells: %j",
    (value) => {
      expect(escapeCsvCell(value)).toBe(`"'${value.replace(/"/g, "\"\"")}"`);
    },
  );

  it("preserves ordinary cells", () => {
    expect(escapeCsvCell("Seat A1")).toBe("\"Seat A1\"");
    expect(escapeCsvCell(null)).toBe("\"\"");
  });
});
