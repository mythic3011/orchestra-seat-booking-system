import { escapeHtml } from "@utils/utils.js";
export const venueNumberingMethods = {
    renderNumberingTab() {
        const sections = this.formData.layout?.sections || [];

        if (sections.length === 0) {
            return `
        <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mt-6">
          <div class="text-center py-12">
            <i class="fas fa-exclamation-circle text-5xl text-gray-400 mb-3"></i>
            <p class="text-sm font-medium text-gray-700">No sections available</p>
            <p class="text-xs text-gray-500 mt-1">Please add at least one section in the Layout tab first</p>
          </div>
        </div>
      `;
        }

        return `
      <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mt-6">
        <div class="mb-6">
          <h3 class="text-lg font-semibold text-gray-900">Seat Numbering Configuration</h3>
          <p class="text-sm text-gray-600 mt-1">Configure how seats are numbered in each section</p>
        </div>

        <div class="space-y-6">
          ${sections.map((section, index) => this.renderSectionNumbering(section, index)).join("")}
        </div>
      </div>
    `;
    },

    /**
     * Render numbering configuration for a section
     * @param {Object} section
     * @param {number} index
     * @returns {string}
     */
    renderSectionNumbering(section, index) {
        const numbering = section.seatNumbering || {
            globalDirection: "ltr",
            startNumber: 1,
            prefix: "",
            suffix: "",
            skipNumbers: [],
        };

        return `
      <div class="border border-gray-200 rounded-lg p-5 bg-gradient-to-r from-white to-gray-50" data-section-index="${index}">
        <h4 class="text-md font-semibold text-gray-900 mb-4">
          ${escapeHtml(section.name || `Section ${index + 1}`)}
        </h4>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">
              Direction
            </label>
            <select
              class="numbering-direction w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              data-section-index="${index}"
            >
              <option value="ltr" ${numbering.globalDirection === "ltr" ? "selected" : ""}>Left to Right (LTR)</option>
              <option value="rtl" ${numbering.globalDirection === "rtl" ? "selected" : ""}>Right to Left (RTL)</option>
            </select>
            <p class="text-xs text-gray-500 mt-1">Direction of seat numbering</p>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">
              Start Number
            </label>
            <input
              type="number"
              class="numbering-start-number w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(numbering.startNumber || 1)}"
              min="1"
              max="500"
              data-section-index="${index}"
            />
            <p class="text-xs text-gray-500 mt-1">First seat number</p>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">
              Prefix
            </label>
            <input
              type="text"
              class="numbering-prefix w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(numbering.prefix || "")}"
              maxlength="5"
              placeholder="e.g., S"
              data-section-index="${index}"
            />
            <p class="text-xs text-gray-500 mt-1">Text before seat number</p>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">
              Suffix
            </label>
            <input
              type="text"
              class="numbering-suffix w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(numbering.suffix || "")}"
              maxlength="5"
              placeholder="e.g., -A"
              data-section-index="${index}"
            />
            <p class="text-xs text-gray-500 mt-1">Text after seat number</p>
          </div>
        </div>

        <div class="mt-4">
          <label class="block text-sm font-medium text-gray-700 mb-2">
            Skip Numbers
          </label>
          <div class="flex flex-wrap gap-2 bg-gray-50 p-3 rounded-lg min-h-16 border border-gray-200" data-skip-container data-section-index="${index}">
            ${(numbering.skipNumbers || [])
                .map(
                    (num) => `
              <span class="inline-flex items-center bg-red-100 text-red-700 text-xs font-medium px-2.5 py-1 rounded">
                ${escapeHtml(num)}
                <button type="button" class="ml-1.5 text-red-500 hover:text-red-700 remove-skip-number" data-section-index="${index}" data-skip-number="${escapeHtml(num)}">×</button>
              </span>
            `
                )
                .join("")}
          </div>
          <div class="flex gap-2 mt-2">
            <input
              type="number"
              class="skip-number-input flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              placeholder="Enter number to skip (e.g., 13)"
              min="1"
              max="500"
              data-section-index="${index}"
            />
            <button
              type="button"
              class="add-skip-number-btn px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-all text-sm font-medium"
              data-section-index="${index}"
            >
              <i class="fas fa-plus mr-1"></i>Add
            </button>
          </div>
          <p class="text-xs text-gray-500 mt-1">Numbers to skip in the sequence (e.g., 13, 14 for superstition)</p>
        </div>

        <div class="mt-4 bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h5 class="text-sm font-semibold text-gray-800 mb-2 flex items-center gap-2">
            <i class="fas fa-eye text-blue-600"></i>
            Preview (First Row)
          </h5>
          <div class="flex flex-wrap gap-1" data-preview-container data-section-index="${index}">
            ${this.generateNumberingPreview(section, numbering)}
          </div>
        </div>
      </div>
    `;
    },

    /**
     * Generate numbering preview for a section
     * @param {Object} section
     * @param {Object} numbering
     * @returns {string}
     */
    generateNumberingPreview(section, numbering) {
        const direction = numbering.globalDirection || "ltr";
        const startNumber = numbering.startNumber || 1;
        const prefix = numbering.prefix || "";
        const suffix = numbering.suffix || "";
        const skipNumbers = new Set(numbering.skipNumbers || []);
        const seatsToShow = Math.min(section.seatsPerRow || 20, 20);

        const preview = [];
        const rowLabel = section.startRow || "A";

        for (let i = 0; i < seatsToShow; i++) {
            const effectiveIndex = direction === "rtl" ? seatsToShow - 1 - i : i;
            let seatNumber = startNumber + effectiveIndex;

            // Skip numbers that are in the skip list
            let skippedCount = 0;
            for (let j = startNumber; j < seatNumber; j++) {
                if (skipNumbers.has(j)) {
                    skippedCount++;
                }
            }
            seatNumber += skippedCount;

            // Check if this number should be skipped
            while (skipNumbers.has(seatNumber)) {
                seatNumber++;
            }

            const label = `${escapeHtml(rowLabel)}${prefix}${seatNumber}${suffix}`;
            preview.push(
                `<span class="px-2 py-1 bg-green-100 text-green-700 text-xs rounded font-mono">${escapeHtml(label)}</span>`
            );
        }

        if (section.seatsPerRow > 20) {
            preview.push(`<span class="px-2 py-1 text-gray-500 text-xs">... +${section.seatsPerRow - 20} more</span>`);
        }

        return preview.join("");
    },

    /**
     * Render Per-Row Override tab
     * @returns {string}
     */
    renderPerRowTab() {
        const sections = this.formData.layout?.sections || [];

        if (sections.length === 0) {
            return `
        <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mt-6">
          <div class="text-center py-12">
            <i class="fas fa-exclamation-circle text-5xl text-gray-400 mb-3"></i>
            <p class="text-sm font-medium text-gray-700">No sections available</p>
            <p class="text-xs text-gray-500 mt-1">Please add at least one section in the Layout tab first</p>
          </div>
        </div>
      `;
        }

        return `
      <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mt-6">
        <div class="mb-6">
          <h3 class="text-lg font-semibold text-gray-900">Per-Row Configuration Overrides</h3>
          <p class="text-sm text-gray-600 mt-1">Customize individual rows with specific patterns and numbering</p>
        </div>

        <div class="space-y-6">
          ${sections.map((section, index) => this.renderSectionRowOverrides(section, index)).join("")}
        </div>
      </div>
    `;
    },

    /**
     * Render row overrides for a section
     * @param {Object} section
     * @param {number} sectionIndex
     * @returns {string}
     */
    renderSectionRowOverrides(section, sectionIndex) {
        const rowLabels = this.generateRowLabels(section);
        const rowsConfig = section.rowsConfig || [];

        return `
      <div class="border border-gray-200 rounded-lg p-5 bg-gradient-to-r from-white to-gray-50">
        <h4 class="text-md font-semibold text-gray-900 mb-4">
          ${escapeHtml(section.name || `Section ${sectionIndex + 1}`)}
        </h4>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="border-r pr-4">
            <h5 class="text-sm font-semibold text-gray-700 mb-3">Rows</h5>
            <div class="space-y-1 max-h-96 overflow-auto">
              ${rowLabels
                .map((label) => {
                    const hasOverride = rowsConfig.some((r) => r.rowLabel === label);
                    return `
                  <button
                    type="button"
                    class="row-select-btn w-full text-left px-3 py-2 text-sm rounded hover:bg-gray-100 transition-all ${hasOverride
                            ? "bg-indigo-50 border-l-4 border-indigo-600 font-medium"
                            : "border-l-4 border-transparent"
                        }"
                    data-section-index="${sectionIndex}"
                    data-row-label="${escapeHtml(label)}"
                  >
                    ${escapeHtml(label)}
                    ${hasOverride
                            ? "<i class=\"fas fa-cog text-indigo-600 float-right\"></i>"
                            : ""
                        }
                  </button>
                `;
                })
                .join("")}
            </div>
          </div>

          <div class="col-span-2" id="row-config-panel-${sectionIndex}">
            <div class="text-center text-gray-500 py-12">
              <i class="fas fa-arrow-left text-4xl mb-2"></i>
              <p class="text-sm">Select a row to configure overrides</p>
            </div>
          </div>
        </div>
      </div>
    `;
    },

    /**
     * Render row configuration panel
     * @param {Object} section
     * @param {number} sectionIndex
     * @param {string} rowLabel
     * @returns {string}
     */
    renderRowConfigPanel(section, sectionIndex, rowLabel) {
        const rowsConfig = section.rowsConfig || [];
        const override = rowsConfig.find((r) => r.rowLabel === rowLabel);
        const numbering = section.seatNumbering || {};

        const config = override || {
            rowLabel,
            direction: numbering.globalDirection || "ltr",
            startNumber: numbering.startNumber || 1,
            prefix: numbering.prefix || "",
            suffix: numbering.suffix || "",
            skip: [],
            pattern: "",
            seatShapes: [],
        };

        return `
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <h5 class="text-sm font-semibold text-gray-900">Row ${escapeHtml(rowLabel)} Configuration</h5>
          ${override
                ? `
            <button
              type="button"
              class="remove-row-override-btn px-3 py-1.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-all text-xs font-medium"
              data-section-index="${sectionIndex}"
              data-row-label="${escapeHtml(rowLabel)}"
            >
              <i class="fas fa-trash mr-1"></i>Remove Override
            </button>
          `
                : ""
            }
        </div>

        <div class="bg-gray-50 p-4 rounded-lg space-y-3">
          <h6 class="text-xs font-semibold text-gray-700 uppercase">Pattern String</h6>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">
              Pattern (S=Seat, H=Gap, E=Empty)
            </label>
            <input
              type="text"
              class="row-pattern w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(config.pattern || "")}"
              placeholder="e.g., SSSSHSSSS (4 seats, gap, 4 seats)"
              data-section-index="${sectionIndex}"
              data-row-label="${escapeHtml(rowLabel)}"
            />
            <p class="text-xs text-gray-500 mt-1">
              S = Seat, H = Horizontal gap, E = Empty position
            </p>
          </div>
        </div>

        <div class="bg-gray-50 p-4 rounded-lg space-y-3">
          <h6 class="text-xs font-semibold text-gray-700 uppercase">Numbering Override</h6>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-medium text-gray-700 mb-1">Direction</label>
              <select
                class="row-direction w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                data-section-index="${sectionIndex}"
                data-row-label="${escapeHtml(rowLabel)}"
              >
                <option value="ltr" ${config.direction === "ltr" ? "selected" : ""}>Left to Right</option>
                <option value="rtl" ${config.direction === "rtl" ? "selected" : ""}>Right to Left</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-700 mb-1">Start Number</label>
              <input
                type="number"
                class="row-start-number w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                value="${escapeHtml(config.startNumber || 1)}"
                min="1"
                max="500"
                data-section-index="${sectionIndex}"
                data-row-label="${escapeHtml(rowLabel)}"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-700 mb-1">Prefix</label>
              <input
                type="text"
                class="row-prefix w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                value="${escapeHtml(config.prefix || "")}"
                maxlength="5"
                data-section-index="${sectionIndex}"
                data-row-label="${escapeHtml(rowLabel)}"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-700 mb-1">Suffix</label>
              <input
                type="text"
                class="row-suffix w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                value="${escapeHtml(config.suffix || "")}"
                maxlength="5"
                data-section-index="${sectionIndex}"
                data-row-label="${escapeHtml(rowLabel)}"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Skip Numbers</label>
            <div class="flex flex-wrap gap-1 bg-white p-2 rounded min-h-10 border border-gray-200" data-row-skip-container data-section-index="${sectionIndex}" data-row-label="${escapeHtml(rowLabel)}">
              ${(config.skip || [])
                .map(
                    (n) => `
                <span class="inline-flex items-center bg-red-100 text-red-700 text-xs px-2 py-1 rounded">
                  ${escapeHtml(n)}
                  <button type="button" class="ml-1 remove-row-skip" data-section-index="${sectionIndex}" data-row-label="${escapeHtml(rowLabel)}" data-skip-number="${escapeHtml(n)}">×</button>
                </span>
              `
                )
                .join("")}
            </div>
            <div class="flex gap-2 mt-2">
              <input
                type="number"
                class="row-skip-input flex-1 px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                placeholder="Number to skip"
                min="1"
                max="500"
                data-section-index="${sectionIndex}"
                data-row-label="${escapeHtml(rowLabel)}"
              />
              <button
                type="button"
                class="add-row-skip-btn px-3 py-1.5 bg-red-600 text-white rounded text-xs font-medium hover:bg-red-700"
                data-section-index="${sectionIndex}"
                data-row-label="${escapeHtml(rowLabel)}"
              >
                <i class="fas fa-plus mr-1"></i>Add
              </button>
            </div>
          </div>
        </div>

        <div class="bg-gray-50 p-4 rounded-lg space-y-3">
          <div class="flex items-center justify-between">
            <h6 class="text-xs font-semibold text-gray-700 uppercase">Seat Shapes</h6>
            <button
              type="button"
              class="add-seat-shape-btn px-3 py-1.5 bg-gray-600 text-white rounded text-xs font-medium hover:bg-gray-700"
              data-section-index="${sectionIndex}"
              data-row-label="${escapeHtml(rowLabel)}"
            >
              <i class="fas fa-plus mr-1"></i>Add Shape
            </button>
          </div>
          <div class="seat-shapes-container space-y-2" data-section-index="${sectionIndex}" data-row-label="${escapeHtml(rowLabel)}">
            ${(config.seatShapes || []).length === 0
                ? "<p class=\"text-xs text-gray-500 italic\">No custom seat shapes configured</p>"
                : (config.seatShapes || []).map((shape, shapeIndex) => this.renderSeatShapeRow(shape, sectionIndex, rowLabel, shapeIndex)).join("")
            }
          </div>
        </div>

        <button
          type="button"
          class="save-row-config-btn w-full px-4 py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-all font-medium shadow-sm hover:shadow-md"
          data-section-index="${sectionIndex}"
          data-row-label="${escapeHtml(rowLabel)}"
        >
          <i class="fas fa-save mr-2"></i>Save Row Configuration
        </button>
      </div>
    `;
    },

    /**
     * Render seat shape configuration row
     * @param {Object} shape
     * @param {number} sectionIndex
     * @param {string} rowLabel
     * @param {number} shapeIndex
     * @returns {string}
     */
    renderSeatShapeRow(shape, sectionIndex, rowLabel, shapeIndex) {
        return `
      <div class="flex items-center gap-3 p-3 bg-white rounded border border-gray-200" data-shape-index="${shapeIndex}">
        <div class="flex-1 grid grid-cols-3 gap-2">
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Positions</label>
            <input
              type="text"
              class="shape-positions w-full px-2 py-1 border border-gray-300 rounded text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml((shape.positions || []).join(","))}"
              placeholder="0,1,2"
              data-section-index="${sectionIndex}"
              data-row-label="${escapeHtml(rowLabel)}"
              data-shape-index="${shapeIndex}"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Shape Type</label>
            <select
              class="shape-type w-full px-2 py-1 border border-gray-300 rounded text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              data-section-index="${sectionIndex}"
              data-row-label="${escapeHtml(rowLabel)}"
              data-shape-index="${shapeIndex}"
            >
              <option value="standard" ${shape.shape === "standard" ? "selected" : ""}>Standard</option>
              <option value="wide" ${shape.shape === "wide" ? "selected" : ""}>Wide</option>
              <option value="accessible" ${shape.shape === "accessible" ? "selected" : ""}>Accessible</option>
              <option value="loveseat" ${shape.shape === "loveseat" ? "selected" : ""}>Loveseat</option>
              <option value="table" ${shape.shape === "table" ? "selected" : ""}>Table</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Width</label>
            <input
              type="number"
              class="shape-width w-full px-2 py-1 border border-gray-300 rounded text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(shape.width || 1.0)}"
              min="0.5"
              max="5"
              step="0.5"
              data-section-index="${sectionIndex}"
              data-row-label="${escapeHtml(rowLabel)}"
              data-shape-index="${shapeIndex}"
            />
          </div>
        </div>
        <button
          type="button"
          class="remove-seat-shape-btn p-2 text-red-600 hover:bg-red-100 rounded transition-all"
          data-section-index="${sectionIndex}"
          data-row-label="${escapeHtml(rowLabel)}"
          data-shape-index="${shapeIndex}"
          title="Remove shape"
        >
          <i class="fas fa-trash text-xs"></i>
        </button>
      </div>
    `;
    },

    /**
     * Generate row labels for a section
     * @param {Object} section
     * @returns {Array<string>}
     */
    generateRowLabels(section) {
        const labels = [];
        const startRow = section.startRow || "A";
        const rows = section.rows || 0;

        for (let i = 0; i < rows; i++) {
            labels.push(this.deriveRowLabel(startRow, i));
        }

        return labels;
    },

    /**
     * Derive row label from start row and offset
     * @param {string} startRow
     * @param {number} offset
     * @returns {string}
     */
    deriveRowLabel(startRow, offset) {
        const toNumber = (str) =>
            str.split("").reduce((acc, c) => acc * 26 + (c.charCodeAt(0) - 64), 0);
        const toLetters = (num) => {
            let n = num;
            let res = "";
            while (n > 0) {
                const rem = (n - 1) % 26;
                res = String.fromCharCode(65 + rem) + res;
                n = Math.floor((n - 1) / 26);
            }
            return res;
        };
        const startNum = toNumber(startRow.toUpperCase());
        return toLetters(startNum + offset);
    },

    /**
     * Render Pricing tab
     * @returns {string}
     */
};
