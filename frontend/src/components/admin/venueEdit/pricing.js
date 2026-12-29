import { escapeHtml } from "@utils/utils.js";
export const venuePricingMethods = {
    renderPricingTab() {
        const priceTiers = this.formData.priceTiers || [];
        const pricingZones = this.formData.pricingZones || [];

        return `
      <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mt-6">
        <div class="mb-6">
          <h3 class="text-lg font-semibold text-gray-900">Pricing Configuration</h3>
          <p class="text-sm text-gray-600 mt-1">Define pricing tiers and zones for your venue</p>
        </div>

        <div class="space-y-6">
          <!-- Pricing Tiers Section -->
          <div class="border border-gray-200 rounded-lg p-5 bg-gradient-to-r from-white to-gray-50">
            <div class="flex items-center justify-between mb-4">
              <div>
                <h4 class="text-md font-semibold text-gray-900">Pricing Tiers</h4>
                <p class="text-xs text-gray-600 mt-1">Define different price levels for your venue</p>
              </div>
              <button
                type="button"
                id="add-price-tier-btn"
                class="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-all shadow-sm hover:shadow-md text-sm font-medium"
              >
                <i class="fas fa-plus mr-2"></i>Add Tier
              </button>
            </div>

            <div id="price-tiers-container" class="space-y-3">
              ${priceTiers.length === 0
                ? `
                <div class="text-center py-8 bg-gray-50 rounded-lg border-2 border-dashed border-gray-300">
                  <i class="fas fa-dollar-sign text-4xl text-gray-400 mb-2"></i>
                  <p class="text-sm text-gray-600">No pricing tiers configured</p>
                  <p class="text-xs text-gray-500 mt-1">Click "Add Tier" to create one</p>
                </div>
              `
                : priceTiers.map((tier, index) => this.renderPriceTierRow(tier, index)).join("")
            }
            </div>
          </div>

          <!-- Pricing Zones Section -->
          <div class="border border-gray-200 rounded-lg p-5 bg-gradient-to-r from-white to-gray-50">
            <div class="flex items-center justify-between mb-4">
              <div>
                <h4 class="text-md font-semibold text-gray-900">Pricing Zones</h4>
                <p class="text-xs text-gray-600 mt-1">Map sections and rows to pricing tiers</p>
              </div>
              <button
                type="button"
                id="add-pricing-zone-btn"
                class="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-all shadow-sm hover:shadow-md text-sm font-medium"
              >
                <i class="fas fa-plus mr-2"></i>Add Zone
              </button>
            </div>

            <div id="pricing-zones-container" class="space-y-3">
              ${pricingZones.length === 0
                ? `
                <div class="text-center py-8 bg-gray-50 rounded-lg border-2 border-dashed border-gray-300">
                  <i class="fas fa-map-marked-alt text-4xl text-gray-400 mb-2"></i>
                  <p class="text-sm text-gray-600">No pricing zones configured</p>
                  <p class="text-xs text-gray-500 mt-1">Click "Add Zone" to create one</p>
                </div>
              `
                : pricingZones.map((zone, index) => this.renderPricingZoneRow(zone, index)).join("")
            }
            </div>
          </div>
        </div>
      </div>
    `;
    },

    /**
     * Render a pricing tier row
     * @param {Object} tier
     * @param {number} index
     * @returns {string}
     */
    renderPriceTierRow(tier, index) {
        return `
      <div class="flex items-center gap-3 p-4 bg-white rounded-lg border border-gray-200 hover:border-indigo-300 transition-all" data-tier-index="${index}">
        <div class="flex-1 grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Tier Name</label>
            <input
              type="text"
              class="tier-name w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(tier.name || "")}"
              placeholder="e.g., VIP"
              data-tier-index="${index}"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Base Price (HKD)</label>
            <input
              type="number"
              class="tier-base-price w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(tier.basePrice || 0)}"
              min="0"
              step="10"
              placeholder="800"
              data-tier-index="${index}"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Tier Level</label>
            <select
              class="tier-level w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              data-tier-index="${index}"
            >
              <option value="vip" ${tier.tier === "vip" ? "selected" : ""}>VIP</option>
              <option value="premium" ${tier.tier === "premium" ? "selected" : ""}>Premium</option>
              <option value="standard" ${tier.tier === "standard" ? "selected" : ""}>Standard</option>
              <option value="economy" ${tier.tier === "economy" ? "selected" : ""}>Economy</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Seat References</label>
            <input
              type="text"
              class="tier-seat-refs w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml((tier.seatRefs || []).join(", "))}"
              placeholder="e.g., a1, a2, b1"
              data-tier-index="${index}"
            />
          </div>
        </div>
        <button
          type="button"
          class="remove-tier-btn p-2 text-red-600 hover:bg-red-50 rounded-lg transition-all"
          data-tier-index="${index}"
          title="Remove tier"
        >
          <i class="fas fa-trash"></i>
        </button>
      </div>
    `;
    },

    /**
     * Render a pricing zone row
     * @param {Object} zone
     * @param {number} index
     * @returns {string}
     */
    renderPricingZoneRow(zone, index) {
        const sections = this.formData.layout?.sections || [];

        return `
      <div class="flex items-center gap-3 p-4 bg-white rounded-lg border border-gray-200 hover:border-indigo-300 transition-all" data-zone-index="${index}">
        <div class="flex-1 grid grid-cols-1 md:grid-cols-5 gap-3">
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Zone ID</label>
            <input
              type="text"
              class="zone-id w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(zone.id || "")}"
              placeholder="e.g., zone-vip-front"
              data-zone-index="${index}"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Zone Name</label>
            <input
              type="text"
              class="zone-name w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml(zone.name || "")}"
              placeholder="e.g., VIP Front Section"
              data-zone-index="${index}"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Tier</label>
            <select
              class="zone-tier w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              data-zone-index="${index}"
            >
              <option value="vip" ${zone.tier === "vip" ? "selected" : ""}>VIP</option>
              <option value="premium" ${zone.tier === "premium" ? "selected" : ""}>Premium</option>
              <option value="standard" ${zone.tier === "standard" ? "selected" : ""}>Standard</option>
              <option value="economy" ${zone.tier === "economy" ? "selected" : ""}>Economy</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Sections</label>
            <select
              multiple
              class="zone-sections w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              data-zone-index="${index}"
              style="height: 60px;"
            >
              ${sections.map((section) => `
                <option value="${escapeHtml(section.name)}" ${(zone.sections || []).includes(section.name) ? "selected" : ""}>
                  ${escapeHtml(section.name)}
                </option>
              `).join("")}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-700 mb-1">Rows</label>
            <input
              type="text"
              class="zone-rows w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              value="${escapeHtml((zone.rows || []).join(", "))}"
              placeholder="e.g., A, B, C"
              data-zone-index="${index}"
            />
          </div>
        </div>
        <button
          type="button"
          class="remove-zone-btn p-2 text-red-600 hover:bg-red-50 rounded-lg transition-all"
          data-zone-index="${index}"
          title="Remove zone"
        >
          <i class="fas fa-trash"></i>
        </button>
      </div>
    `;
    },

    /**
     * Render action buttons
     * @returns {string}
     */
};
