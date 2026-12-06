import { escapeHtml } from "@utils/utils.js";
export const venueActionMethods = {
    renderActions() {
        return `
      <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mt-6">
        <div class="flex items-center justify-between">
          <button
            type="button"
            id="venue-cancel-btn"
            class="px-6 py-3 border-2 border-gray-300 rounded-lg hover:bg-gray-50 transition-all font-medium text-gray-700 shadow-sm hover:shadow"
          >
            <i class="fas fa-times mr-2"></i>Cancel
          </button>
          <div class="flex items-center gap-3">
            <button
              type="button"
              id="venue-preview-btn"
              class="px-6 py-3 border-2 border-indigo-600 text-indigo-600 rounded-lg hover:bg-indigo-50 transition-all font-medium shadow-sm hover:shadow"
            >
              <i class="fas fa-eye mr-2"></i>Preview
            </button>
            <button
              type="button"
              id="venue-save-btn"
              class="px-8 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-all font-semibold shadow-md hover:shadow-lg"
            >
              <i class="fas fa-save mr-2"></i>Save Venue
            </button>
          </div>
        </div>
      </div>
    `;
    },

    /**
     * Mark form as dirty (has unsaved changes)
     */
    markDirty() {
        this.isDirty = true;
    },

    /**
     * Validate form data
     * @returns {boolean} True if valid
     */
    validate() {
        this.validationErrors = {};

        // Validate basic venue info
        if (!this.formData.name || this.formData.name.trim() === "") {
            this.validationErrors.name = "Venue name is required";
        }

        // Validate layout
        if (!this.formData.layout || !this.formData.layout.sections || this.formData.layout.sections.length === 0) {
            this.validationErrors.layout = "At least one section is required";
        }

        // Validate sections
        if (this.formData.layout && this.formData.layout.sections) {
            this.formData.layout.sections.forEach((section, index) => {
                if (!section.name || section.name.trim() === "") {
                    this.validationErrors[`section_${index}_name`] = "Section name is required";
                }
                if (!section.rows || section.rows < 1) {
                    this.validationErrors[`section_${index}_rows`] = "At least 1 row is required";
                }
                if (!section.seatsPerRow || section.seatsPerRow < 1) {
                    this.validationErrors[`section_${index}_seats`] = "At least 1 seat per row is required";
                }

                // Validate pattern strings in row configs
                if (section.rowsConfig) {
                    section.rowsConfig.forEach((rowConfig, rowIndex) => {
                        if (rowConfig.pattern && !this.validatePattern(rowConfig.pattern)) {
                            this.validationErrors[`section_${index}_row_${rowIndex}_pattern`] =
                                "Pattern must only contain S, H, and E characters";
                        }
                    });
                }

                // Validate numbering
                if (section.seatNumbering) {
                    const numbering = section.seatNumbering;
                    if (numbering.startNumber && (numbering.startNumber < 1 || numbering.startNumber > 500)) {
                        this.validationErrors[`section_${index}_start_number`] =
                            "Start number must be between 1 and 500";
                    }
                    if (numbering.prefix && numbering.prefix.length > 5) {
                        this.validationErrors[`section_${index}_prefix`] =
                            "Prefix must be 5 characters or less";
                    }
                    if (numbering.suffix && numbering.suffix.length > 5) {
                        this.validationErrors[`section_${index}_suffix`] =
                            "Suffix must be 5 characters or less";
                    }
                }
            });
        }

        // Validate pricing tiers
        if (this.formData.priceTiers) {
            this.formData.priceTiers.forEach((tier, index) => {
                if (!tier.name || tier.name.trim() === "") {
                    this.validationErrors[`tier_${index}_name`] = "Tier name is required";
                }
                if (tier.basePrice === undefined || tier.basePrice < 0) {
                    this.validationErrors[`tier_${index}_price`] = "Base price must be 0 or greater";
                }
            });
        }

        // Validate pricing zones
        if (this.formData.pricingZones) {
            this.formData.pricingZones.forEach((zone, index) => {
                if (!zone.id || zone.id.trim() === "") {
                    this.validationErrors[`zone_${index}_id`] = "Zone ID is required";
                }
                if (!zone.name || zone.name.trim() === "") {
                    this.validationErrors[`zone_${index}_name`] = "Zone name is required";
                }
            });
        }

        return Object.keys(this.validationErrors).length === 0;
    },

    /**
     * Validate pattern string (only S, H, E characters allowed)
     * @param {string} pattern
     * @returns {boolean}
     */
    validatePattern(pattern) {
        if (!pattern || pattern.trim() === "") {
            return true; // Empty pattern is valid
        }
        return /^[SHE]+$/i.test(pattern.trim());
    },

    /**
     * Show validation errors to user
     * @returns {string} HTML string with error messages
     */
    showValidationErrors() {
        if (Object.keys(this.validationErrors).length === 0) {
            return "";
        }

        const errorMessages = Object.entries(this.validationErrors)
            .map(([key, message]) => `<li class="text-sm">${escapeHtml(message)}</li>`)
            .join("");

        return `
      <div class="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
        <div class="flex items-start gap-3">
          <i class="fas fa-exclamation-circle text-red-600 text-lg mt-0.5"></i>
          <div class="flex-1">
            <h4 class="text-sm font-semibold text-red-900 mb-2">Validation Errors</h4>
            <ul class="list-disc list-inside text-red-800 space-y-1">
              ${errorMessages}
            </ul>
          </div>
        </div>
      </div>
    `;
    },

    /**
     * Get form data
     * @returns {Object}
     */
    getData() {
        return this.formData;
    },

    /**
     * Set form data
     * @param {Object} data
     */
    setData(data) {
        this.formData = data;
    },

    /**
     * Save venue data to backend
     * @returns {Promise<Object>} Saved venue data
     */
    async save() {
        // Validate before saving
        if (!this.validate()) {
            throw new Error("Validation failed");
        }

        const isEdit = !!this.formData.id;
        const url = isEdit
            ? `/api/venues/${this.formData.id}`
            : "/api/venues";
        const method = isEdit ? "PUT" : "POST";

        try {
            const response = await fetch(url, {
                method,
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(this.formData),
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.message || "Failed to save venue");
            }

            const savedVenue = await response.json();
            this.isDirty = false;
            return savedVenue;
        } catch (error) {
            console.error("Error saving venue:", error);
            throw error;
        }
    },

    /**
     * Handle save button click
     * @param {Function} onSuccess - Callback on successful save
     * @param {Function} onError - Callback on error
     */
    async handleSave(onSuccess, onError) {
        try {
            const savedVenue = await this.save();
            if (onSuccess) {
                onSuccess(savedVenue);
            }
        } catch (error) {
            if (onError) {
                onError(error);
            }
        }
    },

    /**
     * Show success message
     * @param {string} message
     */
    showSuccess(message) {
        return `
      <div class="bg-green-50 border border-green-200 rounded-lg p-4 mb-4">
        <div class="flex items-start gap-3">
          <i class="fas fa-check-circle text-green-600 text-lg mt-0.5"></i>
          <div class="flex-1">
            <h4 class="text-sm font-semibold text-green-900">${escapeHtml(message)}</h4>
          </div>
        </div>
      </div>
    `;
    },

    /**
     * Show error message
     * @param {string} message
     */
    showError(message) {
        return `
      <div class="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
        <div class="flex items-start gap-3">
          <i class="fas fa-times-circle text-red-600 text-lg mt-0.5"></i>
          <div class="flex-1">
            <h4 class="text-sm font-semibold text-red-900">${escapeHtml(message)}</h4>
          </div>
        </div>
      </div>
    `;
    },
};
