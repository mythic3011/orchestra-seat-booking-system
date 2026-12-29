import { escapeHtml } from "@utils/utils.js";
export const venueLayoutTabMethods = {
    getDefaultVenueData() {
        return {
            name: "",
            address: "",
            capacity: 0,
            facilities: [],
            contact: "",
            status: "active",
            image: "",
            layout: {
                sections: [
                    {
                        name: "Section 1",
                        rows: 10,
                        seatsPerRow: 20,
                        tier: "standard",
                        startRow: "A",
                        horizontalAisles: [],
                        seatNumbering: {
                            globalDirection: "ltr",
                            startNumber: 1,
                            prefix: "",
                            suffix: "",
                            skipNumbers: [],
                        },
                        rowsConfig: [],
                    },
                ],
            },
        };
    },

    /**
     * Render form header
     * @returns {string}
     */
    renderHeader() {
        const isEdit = !!this.formData.id;
        return `
      <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-2xl font-bold text-gray-900 flex items-center gap-3">
              <i class="fas fa-building text-indigo-600"></i>
              ${isEdit ? "Edit Venue" : "Create New Venue"}
            </h2>
            <p class="text-sm text-gray-600 mt-1">
              ${isEdit
                ? "Update venue information and layout configuration"
                : "Set up a new venue with custom layout and pricing"
            }
            </p>
          </div>
          ${this.isDirty
                ? `
            <div class="flex items-center gap-2 text-sm text-amber-600">
              <i class="fas fa-exclamation-circle"></i>
              <span>Unsaved changes</span>
            </div>
          `
                : ""
            }
        </div>
      </div>
    `;
    },

    /**
     * Render tab navigation
     * @returns {string}
     */
    renderTabNavigation() {
        const tabs = [
            { id: "layout", label: "Layout", icon: "fa-th-large" },
            { id: "numbering", label: "Numbering", icon: "fa-sort-numeric-down" },
            { id: "per-row", label: "Per-Row Override", icon: "fa-cog" },
            { id: "pricing", label: "Pricing", icon: "fa-dollar-sign" },
        ];

        return `
      <div class="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <div class="flex border-b">
          ${tabs
                .map(
                    (tab) => `
            <button
              type="button"
              class="venue-tab flex-1 px-6 py-4 text-sm font-medium transition-all ${this.currentTab === tab.id
                            ? "bg-indigo-50 text-indigo-700 border-b-2 border-indigo-600"
                            : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                        }"
              data-tab="${tab.id}"
            >
              <i class="fas ${tab.icon} mr-2"></i>
              ${tab.label}
            </button>
          `
                )
                .join("")}
        </div>
      </div>
    `;
    },

    /**
     * Render current tab content
     * @returns {string}
     */
    renderTabContent() {
        switch (this.currentTab) {
            case "layout":
                return this.renderLayoutTab();
            case "numbering":
                return this.renderNumberingTab();
            case "per-row":
                return this.renderPerRowTab();
            case "pricing":
                return this.renderPricingTab();
            default:
                return "";
        }
    },

    /**
     * Render Layout tab
     * @returns {string}
     */
    renderLayoutTab() {
        const sections = this.formData.layout?.sections || [];

        return `
      <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mt-6">
        <div class="flex items-center justify-between mb-6">
          <div>
            <h3 class="text-lg font-semibold text-gray-900">Section Configuration</h3>
            <p class="text-sm text-gray-600 mt-1">Define the sections and layout of your venue</p>
          </div>
          <button
            type="button"
            id="add-section-btn"
            class="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-all shadow-sm hover:shadow-md text-sm font-medium"
          >
            <i class="fas fa-plus mr-2"></i>Add Section
          </button>
        </div>

        <div id="sections-container" class="space-y-4">
          ${sections.length === 0
                ? this.renderEmptySections()
                : sections.map((section, index) => this.renderSectionCard(section, index)).join("")
            }
        </div>
      </div>
    `;
    },

    /**
     * Render empty sections placeholder
     * @returns {string}
     */
    renderEmptySections() {
        return `
      <div class="text-center py-12 bg-gradient-to-br from-gray-50 to-gray-100 rounded-lg border-2 border-dashed border-gray-300">
        <i class="fas fa-th-large text-5xl text-gray-400 mb-3"></i>
        <p class="text-sm font-medium text-gray-700">No sections configured</p>
        <p class="text-xs text-gray-500 mt-1">Click "Add Section" to create your first section</p>
      </div>
    `;
    },

    /**
     * Render a section card
     * @param {Object} section
     * @param {number} index
     * @returns {string}
     */
    renderSectionCard(section, index) {
        const horizontalAisles = section.horizontalAisles || [];

        return `
      <div class="border border-gray-200 rounded-lg p-5 bg-gradient-to-r from-white to-gray-50 hover:border-indigo-300 transition-all" data-section-index="${index}">
        <div class="flex items-start justify-between mb-4">
          <div class="flex-1">
            <h4 class="text-md font-semibold text-gray-900 mb-3">Section ${index + 1}</h4>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-medium text-gray-700 mb-1">
                  Section Name <span class="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  class="section-name w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  value="${escapeHtml(section.name || "")}"
                  placeholder="e.g., Orchestra, Balcony"
                  data-section-index="${index}"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-700 mb-1">
                  Rows <span class="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  class="section-rows w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  value="${escapeHtml(section.rows || 10)}"
                  min="1"
                  max="200"
                  data-section-index="${index}"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-700 mb-1">
                  Seats per Row <span class="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  class="section-seats-per-row w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  value="${escapeHtml(section.seatsPerRow || 20)}"
                  min="1"
                  max="200"
                  data-section-index="${index}"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-700 mb-1">
                  Tier
                </label>
                <select
                  class="section-tier w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  data-section-index="${index}"
                >
                  <option value="vip" ${section.tier === "vip" ? "selected" : ""}>VIP</option>
                  <option value="premium" ${section.tier === "premium" ? "selected" : ""}>Premium</option>
                  <option value="standard" ${section.tier === "standard" ? "selected" : ""}>Standard</option>
                  <option value="economy" ${section.tier === "economy" ? "selected" : ""}>Economy</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-700 mb-1">
                  Start Row
                </label>
                <input
                  type="text"
                  class="section-start-row w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  value="${escapeHtml(section.startRow || "A")}"
                  maxlength="3"
                  placeholder="A"
                  data-section-index="${index}"
                />
              </div>
            </div>
          </div>
          <button
            type="button"
            class="remove-section-btn ml-4 p-2 text-red-600 hover:bg-red-50 rounded-lg transition-all"
            data-section-index="${index}"
            title="Remove section"
          >
            <i class="fas fa-trash"></i>
          </button>
        </div>

        <div class="mt-4 pt-4 border-t border-gray-200">
          <div class="flex items-center justify-between mb-3">
            <h5 class="text-sm font-semibold text-gray-900">Horizontal Aisles</h5>
            <button
              type="button"
              class="add-aisle-btn px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-all text-xs font-medium"
              data-section-index="${index}"
            >
              <i class="fas fa-plus mr-1"></i>Add Aisle
            </button>
          </div>

          <div class="aisles-container space-y-2" data-section-index="${index}">
            ${horizontalAisles.length === 0
                ? "<p class=\"text-xs text-gray-500 italic\">No horizontal aisles configured</p>"
                : horizontalAisles.map((aisle, aisleIndex) => this.renderAisleRow(aisle, index, aisleIndex)).join("")
            }
          </div>
        </div>
      </div>
    `;
    },

    /**
     * Render a horizontal aisle row
     * @param {Object} aisle
     * @param {number} sectionIndex
     * @param {number} aisleIndex
     * @returns {string}
     */
    renderAisleRow(aisle, sectionIndex, aisleIndex) {
        return `
      <div class="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200" data-aisle-index="${aisleIndex}">
        <div class="flex-1 grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">After Row</label>
            <input
              type="text"
              class="aisle-after-row w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(aisle.afterRow || "")}"
              placeholder="e.g., H"
              data-section-index="${sectionIndex}"
              data-aisle-index="${aisleIndex}"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Height (units)</label>
            <input
              type="number"
              class="aisle-height w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(aisle.height || 1)}"
              min="0.5"
              max="10"
              step="0.5"
              data-section-index="${sectionIndex}"
              data-aisle-index="${aisleIndex}"
            />
          </div>
        </div>
        <button
          type="button"
          class="remove-aisle-btn p-2 text-red-600 hover:bg-red-100 rounded transition-all"
          data-section-index="${sectionIndex}"
          data-aisle-index="${aisleIndex}"
          title="Remove aisle"
        >
          <i class="fas fa-trash text-sm"></i>
        </button>
      </div>
    `;
    },

    /**
     * Render Numbering tab
     * @returns {string}
     */
};
