import { VenueLayoutEditorSVG } from "./VenueLayoutEditorSVG.js";
import { escapeHtml } from "@utils/utils.js";
import { layoutMarkupMethods } from "./venueLayout/markup.js";
import { layoutEventMethods } from "./venueLayout/events.js";
import { layoutPreviewMethods } from "./venueLayout/preview.js";

export const VenueLayoutEditor = {
  ...layoutMarkupMethods,
  ...layoutEventMethods,
  ...layoutPreviewMethods,
};
