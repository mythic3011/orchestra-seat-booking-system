import { VenueLayoutEditorSVG } from "../VenueLayoutEditorSVG.js";
import { escapeHtml } from "@utils/utils.js";

export const layoutPreviewMethods = {
  extractLayoutData(container) {
    const $container = $(container);
    const sections = [];

    $container.find("[data-section-index]").each(function() {
      const $section = $(this);

      const name = $section.find(".section-name").val() || "";
      const rows = parseInt($section.find(".section-rows").val(), 10) || 0;
      const seatsPerRow = parseInt($section.find(".section-seats-per-row").val(), 10) || 0;
      const tier = $section.find(".section-tier").val() || "standard";
      const startRow = $section.find(".section-start-row").val() || "A";

      const aisles = [];
      $section.find("[data-aisle-index]").each(function() {
        const $aisle = $(this);
        aisles.push({
          type: $aisle.find(".aisle-type").val(),
          mode: $aisle.find(".aisle-mode").val(),
          position: parseInt($aisle.find(".aisle-position").val(), 10),
          width: parseFloat($aisle.find(".aisle-width").val()),
          label: $aisle.find(".aisle-label").val() || ""
        });
      });

      const seatNumbering = {
        globalDirection: $section.find("#global-direction").val() || "L_TO_R",
        startNumber: parseInt($section.find("#start-number").val(), 10) || 1,
        prefix: $section.find("#seat-prefix").val() || "",
        suffix: $section.find("#seat-suffix").val() || "",
        skipNumbers: [],
        skipSeatIndices: []
      };

      $section.find("#skip-numbers-container span").each(function() {
        const num = parseInt($(this).text().trim(), 10);
        if (!isNaN(num)) {
          seatNumbering.skipNumbers.push(num);
        }
      });

      $section.find("#skip-indices-container span").each(function() {
        const idx = parseInt($(this).text().trim(), 10);
        if (!isNaN(idx)) {
          seatNumbering.skipSeatIndices.push(idx);
        }
      });

      sections.push({
        name,
        rows,
        seatsPerRow,
        tier,
        startRow,
        seatNumbering,
        aisles,
        rowsConfig: [],
        horizontalAisles: []
      });
    });

    return {
      sections: sections.length > 0 ? sections : []
    };
  },

  updatePreview(container, section, zoomLevel = 1) {
    const $container = $(container);
    const $preview = $container.find("#layout-preview");

    if (!section || !section.rows || !section.seatsPerRow) {
      $preview.html(`
        <div class="text-center text-gray-500 py-8">
          <i class="fas fa-exclamation-triangle text-4xl mb-2"></i>
          <p>Invalid section configuration</p>
        </div>
      `);
      return;
    }

    const seatSize = 32 * zoomLevel;
    const seatGap = 3 * zoomLevel;
    const aisleWidth = 30 * zoomLevel;
    const rowGap = 2 * zoomLevel;

    const aisles = section.aisles || [];
    const verticalAisles = aisles.filter(a => a.type === "vertical").sort((a, b) => a.position - b.position);
    const horizontalAisles = aisles.filter(a => a.type === "horizontal").sort((a, b) => a.position - b.position);

    const numbering = section.seatNumbering || {
      globalDirection: "L_TO_R",
      startNumber: 1,
      prefix: "",
      suffix: "",
      skipNumbers: [],
      skipSeatIndices: []
    };

    const skipIndices = new Set(numbering.skipSeatIndices || []);
    const skipNumbers = new Set(numbering.skipNumbers || []);

    const capacity = this.calculateSectionCapacity(section);
    const totalSeats = section.rows * section.seatsPerRow;
    const aisleCount = verticalAisles.length;

    const tierColors = {
      vip: { bg: "bg-purple-100", border: "border-purple-400", text: "text-purple-700" },
      premium: { bg: "bg-blue-100", border: "border-blue-400", text: "text-blue-700" },
      standard: { bg: "bg-green-100", border: "border-green-400", text: "text-green-700" },
      economy: { bg: "bg-gray-100", border: "border-gray-400", text: "text-gray-700" }
    };

    const tierColor = tierColors[section.tier] || tierColors.standard;

    let html = `
      <div class="mb-4 p-4 bg-gradient-to-r from-slate-50 to-slate-100 rounded-lg border-2 border-slate-200 shadow-sm">
        <div class="flex items-center justify-between mb-2">
          <div class="flex items-center gap-3">
            <div class="flex items-center gap-2">
              <i class="fas fa-theater-masks text-indigo-600 text-lg"></i>
              <span class="font-bold text-lg text-gray-800">${escapeHtml(section.name)}</span>
            </div>
            <span class="px-3 py-1 ${tierColor.bg} ${tierColor.border} ${tierColor.text} text-xs font-semibold rounded-full border">
              ${section.tier.toUpperCase()}
            </span>
          </div>
          <div class="text-right">
            <div class="text-xs text-gray-500">Effective Capacity</div>
            <div class="text-2xl font-bold text-indigo-600">${capacity}</div>
          </div>
        </div>
        <div class="grid grid-cols-4 gap-3 text-xs">
          <div class="bg-white rounded px-3 py-2 border border-slate-200">
            <div class="text-gray-500">Rows</div>
            <div class="font-semibold text-gray-800">${section.rows}</div>
          </div>
          <div class="bg-white rounded px-3 py-2 border border-slate-200">
            <div class="text-gray-500">Seats/Row</div>
            <div class="font-semibold text-gray-800">${section.seatsPerRow}</div>
          </div>
          <div class="bg-white rounded px-3 py-2 border border-slate-200">
            <div class="text-gray-500">Aisles</div>
            <div class="font-semibold text-gray-800">${aisleCount}</div>
          </div>
          <div class="bg-white rounded px-3 py-2 border border-slate-200">
            <div class="text-gray-500">Total Seats</div>
            <div class="font-semibold text-gray-800">${totalSeats}</div>
          </div>
        </div>
      </div>

      <div class="mb-3 flex items-center gap-4 text-xs">
        <div class="flex items-center gap-2">
          <div class="w-6 h-6 ${tierColor.bg} ${tierColor.border} border rounded"></div>
          <span class="text-gray-600">Available Seat</span>
        </div>
        <div class="flex items-center gap-2">
          <div class="w-6 h-6 bg-red-100 border-red-300 border rounded"></div>
          <span class="text-gray-600">Skipped Number</span>
        </div>
        <div class="flex items-center gap-2">
          <div class="w-6 h-6 border-2 border-dashed border-gray-300 bg-gray-50 rounded"></div>
          <span class="text-gray-600">Skipped Seat</span>
        </div>
        <div class="flex items-center gap-2">
          <div class="w-6 h-6 bg-amber-50 border-amber-300 border-2 rounded"></div>
          <span class="text-gray-600">Aisle</span>
        </div>
      </div>

      <div class="bg-slate-800 rounded-lg p-2 mb-4 text-center">
        <div class="text-white text-xs font-semibold tracking-wider">
          <i class="fas fa-film mr-2"></i>STAGE / SCREEN
        </div>
      </div>

      <div class="relative overflow-auto" style="max-height: 500px;">
        <div style="transform: scale(${zoomLevel}); transform-origin: top left; display: inline-block;">
    `;

    const rowLabels = this.generateRowLabels(section);

    for (let rowIdx = 0; rowIdx < section.rows; rowIdx++) {
      const rowLabel = rowLabels[rowIdx];

      const horizontalAisleAfterRow = horizontalAisles.find(a => a.position === rowIdx);

      html += `<div class="flex items-center" style="margin-bottom: ${rowGap}px;">`;
      html += `<div style="width: 40px; min-width: 40px;" class="text-xs font-bold text-gray-700 text-center mr-2 bg-slate-100 rounded px-2 py-1">${rowLabel}</div>`;
      html += "<div class=\"flex items-center\">";

      for (let seatIdx = 0; seatIdx < section.seatsPerRow; seatIdx++) {
        const aisleAtPosition = verticalAisles.find(a => a.position === seatIdx);

        if (aisleAtPosition) {
          const aisleWidthPx = aisleWidth * (aisleAtPosition.width || 1);
          html += `<div style="width: ${aisleWidthPx}px; height: ${seatSize}px; margin: 0 ${seatGap}px;"
            class="flex flex-col items-center justify-center bg-amber-50 border-2 border-amber-300 rounded relative"
            title="Aisle: ${escapeHtml(aisleAtPosition.label || "Unnamed")} (Width: ${aisleAtPosition.width})">
            <div class="text-xs text-amber-700 font-semibold" style="writing-mode: vertical-rl; transform: rotate(180deg);">
              ${escapeHtml(aisleAtPosition.label || "AISLE")}
            </div>
          </div>`;
        }

        const effectiveIndex = numbering.globalDirection === "R_TO_L"
          ? section.seatsPerRow - 1 - seatIdx
          : seatIdx;
        const seatNumber = numbering.startNumber + effectiveIndex;
        const isSkipped = skipIndices.has(seatIdx);
        const isSkippedNumber = skipNumbers.has(seatNumber);

        if (isSkipped) {
          html += `<div style="width: ${seatSize}px; height: ${seatSize}px; margin-right: ${seatGap}px;"
            class="border-2 border-dashed border-gray-300 rounded flex items-center justify-center bg-gray-50 hover:bg-gray-100 transition-colors"
            title="Skipped seat at index ${seatIdx}">
            <span class="text-xs text-gray-400 font-bold">×</span>
          </div>`;
        } else {
          const displayLabel = `${numbering.prefix}${seatNumber}${numbering.suffix}`;
          const seatBg = isSkippedNumber ? "bg-red-100 hover:bg-red-200" : `${tierColor.bg} hover:brightness-95`;
          const seatBorder = isSkippedNumber ? "border-red-400" : tierColor.border;
          const seatText = isSkippedNumber ? "text-red-700" : tierColor.text;

          html += `<div style="width: ${seatSize}px; height: ${seatSize}px; margin-right: ${seatGap}px;"
            class="border-2 ${seatBorder} ${seatBg} rounded flex items-center justify-center transition-all cursor-pointer shadow-sm hover:shadow-md"
            title="Seat ${rowLabel}${displayLabel}${isSkippedNumber ? " (Skipped Number)" : ""}">
            <span class="text-xs font-mono font-semibold ${seatText}">${displayLabel}</span>
          </div>`;
        }
      }

      html += "</div>";
      html += `<div style="width: 40px; min-width: 40px;" class="text-xs font-bold text-gray-700 text-center ml-2 bg-slate-100 rounded px-2 py-1">${rowLabel}</div>`;
      html += "</div>";

      if (horizontalAisleAfterRow) {
        const hAisleHeight = 20 * (horizontalAisleAfterRow.height || 1) * zoomLevel;
        html += `<div style="height: ${hAisleHeight}px; margin: ${seatGap}px 0;"
          class="w-full bg-amber-50 border-2 border-amber-300 rounded flex items-center justify-center"
          title="Horizontal Aisle after row ${rowLabel}">
          <span class="text-xs text-amber-700 font-semibold">HORIZONTAL AISLE</span>
        </div>`;
      }
    }

    html += "</div></div>";

    $preview.html(html);

    $container.find("#effective-capacity").text(`${capacity} seats`);
  },

  updatePreviewSVG(container, section, zoomLevel, stateManager) {
    const $container = $(container);
    const $preview = $container.find("#layout-preview");

    const $toolbar = $preview.find("#floating-toolbar");
    const toolbarExists = $toolbar.length > 0;
    let toolbarHtml = "";

    if (toolbarExists) {
      toolbarHtml = $toolbar.prop("outerHTML");
    }

    const svgHtml = VenueLayoutEditorSVG.renderSVGPreview(section, zoomLevel);
    $preview.html(svgHtml);

    if (toolbarExists) {
      $preview.prepend(toolbarHtml);
    }

    const capacity = VenueLayoutEditorSVG.calculateCapacity(section);
    $container.find("#effective-capacity").text(`${capacity} seats`);

    const { initSeatMapPanzoom } = window;
    VenueLayoutEditorSVG.attachSVGInteractions($preview, section, stateManager, this, initSeatMapPanzoom);
  },

  calculateSectionCapacity(section) {
    if (!section || !section.rows || !section.seatsPerRow) {
      return 0;
    }

    let capacity = section.rows * section.seatsPerRow;

    const skipIndices = section.seatNumbering?.skipSeatIndices || [];
    capacity -= skipIndices.length * section.rows;

    const rowsConfig = section.rowsConfig || [];
    rowsConfig.forEach(rowConfig => {
      const emptySeats = rowConfig.emptySeatIndices?.length || 0;
      capacity -= emptySeats;
    });

    return Math.max(0, capacity);
  },

  validateLayout(layout) {
    const errors = [];

    if (!layout || !layout.sections || layout.sections.length === 0) {
      errors.push({
        field: "sections",
        message: "At least one section is required"
      });
      return errors;
    }

    layout.sections.forEach((section, idx) => {
      if (!section.name || section.name.trim() === "") {
        errors.push({
          field: `sections[${idx}].name`,
          message: `Section ${idx + 1}: Name is required`
        });
      }

      if (!section.rows || typeof section.rows !== "number" || section.rows <= 0) {
        errors.push({
          field: `sections[${idx}].rows`,
          message: `Section ${idx + 1}: Rows must be a positive number`
        });
      }

      if (!section.seatsPerRow || typeof section.seatsPerRow !== "number" || section.seatsPerRow <= 0) {
        errors.push({
          field: `sections[${idx}].seatsPerRow`,
          message: `Section ${idx + 1}: Seats per row must be a positive number`
        });
      }

      if (section.aisles && Array.isArray(section.aisles)) {
        section.aisles.forEach((aisle, aisleIdx) => {
          if (typeof aisle.position !== "number" || aisle.position < 0) {
            errors.push({
              field: `sections[${idx}].aisles[${aisleIdx}].position`,
              message: `Section ${idx + 1}, Aisle ${aisleIdx + 1}: Position must be a non-negative number`
            });
          }

          if (aisle.type === "vertical" && aisle.position >= section.seatsPerRow) {
            errors.push({
              field: `sections[${idx}].aisles[${aisleIdx}].position`,
              message: `Section ${idx + 1}, Aisle ${aisleIdx + 1}: Position must be less than seats per row (${section.seatsPerRow})`
            });
          }

          if (aisle.type === "horizontal" && aisle.position >= section.rows) {
            errors.push({
              field: `sections[${idx}].aisles[${aisleIdx}].position`,
              message: `Section ${idx + 1}, Aisle ${aisleIdx + 1}: Position must be less than number of rows (${section.rows})`
            });
          }

          if (typeof aisle.width !== "number" || aisle.width < 0.5 || aisle.width > 10) {
            errors.push({
              field: `sections[${idx}].aisles[${aisleIdx}].width`,
              message: `Section ${idx + 1}, Aisle ${aisleIdx + 1}: Width must be between 0.5 and 10`
            });
          }
        });
      }

      if (section.seatNumbering) {
        const numbering = section.seatNumbering;

        if (numbering.startNumber && (typeof numbering.startNumber !== "number" || numbering.startNumber <= 0)) {
          errors.push({
            field: `sections[${idx}].seatNumbering.startNumber`,
            message: `Section ${idx + 1}: Start number must be a positive number`
          });
        }
      }
    });

    return errors;
  },
};
