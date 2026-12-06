import { afterEach, describe, expect, it, vi } from "vitest";
import $ from "jquery";
import { VenueLayoutEditor } from "../../VenueLayoutEditor.js";
import { VenueLayoutEditorSVG } from "../../VenueLayoutEditorSVG.js";

afterEach(() => {
  vi.restoreAllMocks();
  delete globalThis.$;
  document.body.innerHTML = "";
});

describe("composed layout editor", () => {
  it("renders a tab from a delegated click with the editor receiver", () => {
    globalThis.$ = $;
    const section = { name: "Main", rows: 1, seatsPerRow: 2, startRow: "A" };
    document.body.innerHTML = VenueLayoutEditor.create({ sections: [section] });
    const state = {
      getCurrentSection: () => section,
      setActiveTab: vi.fn(),
    };
    VenueLayoutEditor.attachEventHandlers(document.body, state);
    $(".layout-tab[data-tab=numbering]").trigger("click");
    expect(state.setActiveTab).toHaveBeenCalledWith("numbering");
    expect(document.querySelector("#tab-content #global-direction").value).toBe("L_TO_R");
    expect(document.querySelector("#tab-content #start-number").value).toBe("1");
  });

  it("passes the composed editor to SVG interactions", () => {
    globalThis.$ = $;
    document.body.innerHTML = "<div id=\"layout-preview\"></div><div id=\"effective-capacity\"></div>";
    vi.spyOn(VenueLayoutEditorSVG, "renderSVGPreview").mockReturnValue("<svg></svg>");
    vi.spyOn(VenueLayoutEditorSVG, "calculateCapacity").mockReturnValue(2);
    const interactions = vi.spyOn(VenueLayoutEditorSVG, "attachSVGInteractions").mockImplementation(() => {});
    const section = { rows: 1, seatsPerRow: 2 };
    const state = {};
    VenueLayoutEditor.updatePreviewSVG(document.body, section, 1, state);
    expect(interactions).toHaveBeenCalledWith(
      expect.anything(), section, state, VenueLayoutEditor, undefined,
    );
    expect(document.querySelector("#effective-capacity").textContent).toBe("2 seats");
  });
});
