import { FormComponents } from "@components/FormComponents.js";
import { venueLayoutTabMethods } from "./venueEdit/layout.js";
import { venueNumberingMethods } from "./venueEdit/numbering.js";
import { venuePricingMethods } from "./venueEdit/pricing.js";
import { venueActionMethods } from "./venueEdit/actions.js";

export const VenueEditForm = {
    currentTab: "layout",
    formData: {},
    isDirty: false,
    validationErrors: {},

    /**
     * Initialize and render the venue edit form
     * @param {Object} venue - Existing venue data or null for new venue
     * @returns {string} HTML string
     */
    render(venue = null) {
        this.formData = venue || this.getDefaultVenueData();
        this.isDirty = false;
        this.validationErrors = {};

        return `
      <div class="venue-edit-form">
        ${this.renderHeader()}
        ${this.renderTabNavigation()}
        <div class="tab-content mt-6">
          ${this.renderTabContent()}
        </div>
        ${this.renderActions()}
      </div>
    `;
    },

    ...venueLayoutTabMethods,
    ...venueNumberingMethods,
    ...venuePricingMethods,
    ...venueActionMethods,
};
