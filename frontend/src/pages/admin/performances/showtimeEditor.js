import dayjs from "dayjs";
import $ from "jquery";
import Swal from "sweetalert2";
import { SYSTEM_TICKET_TYPE_IDS } from "@/store/constants.js";
import {
  SeatMap,
  SeatLayoutCustomizer,
} from "@components/index.js";
import { getTierBadge, TIER_OPTIONS } from "@config/tierConfig.js";
import { ticketTypeService, storage } from "@services/index.js";
import { attachSeatTooltipListeners } from "@utils/booking/seatTooltip.js";
import { initializeSeatDetails } from "@utils/booking/seatUtils.js";
import { showtimeManager } from "@utils/booking/showtimeManager.js";
import {
  getSectionColor,
  getSeatStatusColor,
  SwalColors,
} from "@utils/colors.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";

const DEFAULT_SEAT_LAYOUT = {
  rows: 5,
  seatsPerRow: 8,
};
let nextSeatEditorId = 0;

export const showtimeEditorMethods = {
  removePricingSection(showtimeIndex, sectionIndex) {
    if (!this.showtimes[showtimeIndex]?.pricing?.sections) {return;}

    const section = this.showtimes[showtimeIndex].pricing.sections[sectionIndex];
    const sectionName = section?.section || `Section ${sectionIndex + 1}`;

    Swal.fire({
      title: "<i class=\"fas fa-exclamation-triangle text-yellow-500 mr-2\"></i>Remove Price Tier?",
      html: `
        <div class="text-left">
          <p class="text-gray-700 mb-3">
            Are you sure you want to remove the price tier <strong>"${escapeHtml(sectionName)}"</strong>?
          </p>
          <div class="bg-gray-50 rounded-lg p-3 text-sm">
            <p class="text-gray-600 mb-1"><strong>Tier:</strong> ${escapeHtml(section?.tier || "N/A")}</p>
            <p class="text-gray-600"><strong>Base Price:</strong> $${escapeHtml(section?.basePrice || 0)}</p>
          </div>
          <p class="text-red-600 text-sm mt-3">
            <i class="fas fa-info-circle mr-1"></i>This action cannot be undone.
          </p>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: "<i class=\"fas fa-trash mr-2\"></i>Yes, Remove",
      cancelButtonText: "Cancel",
      confirmButtonColor: SwalColors.danger,
      cancelButtonColor: SwalColors.secondary,
      reverseButtons: true
    }).then((result) => {
      if (result.isConfirmed) {
        this.showtimes[showtimeIndex].pricing.sections.splice(sectionIndex, 1);
        this.renderShowtimes();
        notify.success(`Price tier "${sectionName}" removed successfully`);
      }
    });
  },

  async addCustomTier(showtimeIndex, sectionIndex) {
    const { value: customTier } = await Swal.fire({
      title:
        "<i class=\"fas fa-layer-group text-purple-600 mr-2\"></i>Add Custom Tier",
      html: `
        <div class="text-left space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">Custom Tier Name</label>
            <input id="custom-tier-name" type="text"
              class="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-black"
              placeholder="e.g., Gold, Silver, Box Seats, Gallery">
            <p class="text-xs text-gray-500 mt-2">
              <i class="fas fa-info-circle mr-1"></i>
              Enter a custom tier name for this seating section
            </p>
          </div>
          <div class="bg-purple-50 border border-purple-200 rounded-lg p-3">
            <p class="text-xs text-purple-900">
              <strong>Examples:</strong> Gold Circle, Silver Circle, Box Seats, Gallery, Dress Circle, Upper Circle, Stalls
            </p>
          </div>
        </div>
      `,
      width: "500px",
      showCancelButton: true,
      confirmButtonText: "Add Tier",
      cancelButtonText: "Cancel",
      confirmButtonColor: SwalColors.primary,
      preConfirm: () => {
        const name = $("#custom-tier-name").val().trim();
        if (!name) {
          Swal.showValidationMessage("Please enter a tier name");
          return false;
        }
        if (name.length > 30) {
          Swal.showValidationMessage("Tier name must be 30 characters or less");
          return false;
        }
        return name;
      },
    });

    if (
      customTier &&
      this.showtimes[showtimeIndex]?.pricing?.sections[sectionIndex]
    ) {
      this.showtimes[showtimeIndex].pricing.sections[sectionIndex].tier =
        customTier;
      this.renderShowtimes();
      notify.success(`Custom tier "${customTier}" added successfully`);
    }
  },

  parseRowsInput(input) {
    if (!input || typeof input !== "string") {return [];}

    const rows = [];
    const parts = input.split(",").map((p) => p.trim().toUpperCase());

    for (const part of parts) {
      if (part.includes("-")) {
        const [start, end] = part.split("-").map((s) => s.trim());
        if (start && end && start.length === 1 && end.length === 1) {
          const startCode = start.charCodeAt(0);
          const endCode = end.charCodeAt(0);
          if (startCode <= endCode) {
            for (let code = startCode; code <= endCode; code++) {
              rows.push(String.fromCharCode(code));
            }
          }
        }
      } else if (part.length > 0) {
        rows.push(part);
      }
    }

    return [...new Set(rows)];
  },

  async addCustomTicketType(showtimeIndex) {
    const result = await Swal.fire({
      title:
        "<i class=\"fas fa-ticket-alt text-green-600 mr-2\"></i>Add Custom Ticket Type",
      html: `
        <div class="text-left space-y-4 text-gray-900">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">Ticket Type Name</label>
            <input type="text" id="customTicketTypeName" class="swal2-input w-full" placeholder="e.g., Military, Group, Family Pass">
          </div>

          <div class="border-t pt-4">
            <label class="block text-sm font-medium text-gray-700 mb-2">
              <i class="fas fa-tag mr-1"></i>Default Pricing (Optional)
            </label>
            <div class="space-y-3">
              <div class="flex gap-2">
                <select id="pricingType" class="swal2-select w-1/2">
                  <option value="none">No Default</option>
                  <option value="percentage">Percentage</option>
                  <option value="fixed">Fixed Amount</option>
                </select>
                <input type="number" id="pricingValue" class="swal2-input w-1/2" placeholder="Value" disabled min="0" step="0.01">
              </div>
              <div class="flex gap-2">
                <label class="flex items-center">
                  <input type="radio" name="pricingModifier" value="discount" checked class="mr-2">
                  <span class="text-sm text-gray-900">Discount</span>
                </label>
                <label class="flex items-center">
                  <input type="radio" name="pricingModifier" value="markup" class="mr-2">
                  <span class="text-sm text-gray-900">Markup</span>
                </label>
              </div>
              <div id="pricingPreview" class="text-xs text-gray-600 bg-gray-50 p-2 rounded hidden"></div>
            </div>
          </div>

          <div class="bg-blue-50 p-3 rounded-lg text-sm text-blue-800">
            <i class="fas fa-info-circle mr-2"></i>
            This ticket type will be saved and available for all future performances. Default pricing will auto-calculate prices based on the first ticket type in each section.
          </div>
        </div>
      `,
      width: "600px",
      showCancelButton: true,
      confirmButtonText: "Add Ticket Type",
      didOpen: () => {
        const $pricingType = $("#pricingType");
        const $pricingValue = $("#pricingValue");
        const $pricingPreview = $("#pricingPreview");

        $pricingType.on("change", (e) => {
          if ($(e.target).val() === "none") {
            $pricingValue.prop("disabled", true).val("");
            $pricingPreview.addClass("hidden");
          } else {
            $pricingValue.prop("disabled", false);
            $pricingPreview.removeClass("hidden");
            updatePreview();
          }
        });

        $pricingValue.on("input", updatePreview);
        $("input[name=\"pricingModifier\"]").on("change", updatePreview);

        function updatePreview() {
          const type = $pricingType.val();
          const value = parseFloat($pricingValue.val()) || 0;
          const modifier = $("input[name=\"pricingModifier\"]:checked").val();

          if (type === "none" || !value) {
            $pricingPreview.addClass("hidden");
            return;
          }

          let example = "";
          if (type === "percentage") {
            if (modifier === "discount") {
              const discounted = 100 - value;
              example = `Example: $100 standard ticket → $${discounted.toFixed(
                2
              )} (${value}% off)`;
            } else {
              const marked = 100 + value;
              example = `Example: $100 standard ticket → $${marked.toFixed(
                2
              )} (+${value}%)`;
            }
          } else if (type === "fixed") {
            if (modifier === "discount") {
              const discounted = 100 - value;
              example = `Example: $100 standard ticket → $${discounted.toFixed(
                2
              )} (-$${value})`;
            } else {
              const marked = 100 + value;
              example = `Example: $100 standard ticket → $${marked.toFixed(
                2
              )} (+$${value})`;
            }
          }

          $pricingPreview.text(example).removeClass("hidden");
        }
      },
      preConfirm: () => {
        const name = $("#customTicketTypeName").val().trim();
        if (!name) {
          Swal.showValidationMessage("Please enter a ticket type name");
          return false;
        }

        const exists = this.ticketTypes.some(
          (t) => t.name.toLowerCase() === name.toLowerCase()
        );

        if (exists) {
          Swal.showValidationMessage("This ticket type already exists");
          return false;
        }

        const pricingType = $("#pricingType").val();
        const pricingValue = parseFloat($("#pricingValue").val()) || 0;
        const pricingModifier = $(
          "input[name=\"pricingModifier\"]:checked"
        ).val();

        if (pricingType !== "none" && pricingValue <= 0) {
          Swal.showValidationMessage("Please enter a valid pricing value");
          return false;
        }

        return {
          name,
          pricing:
            pricingType !== "none"
              ? {
                type: pricingType,
                value: pricingValue,
                modifier: pricingModifier,
              }
              : null,
        };
      },
    });

    if (result.isConfirmed) {
      try {
        const newType = await ticketTypeService.create(result.value);
        this.ticketTypes = await ticketTypeService.getAll();

        this.showtimes = showtimeManager.addTicketTypeToShowtimes(
          this.showtimes,
          newType
        );

        this.renderShowtimes();

        const pricingMsg = newType.pricing
          ? ` with ${newType.pricing.modifier === "discount" ? "discount" : "markup"
          } auto-calculated`
          : "";
        notify.success(
          `Ticket type "${newType.name}" added successfully${pricingMsg}!`
        );
      } catch (error) {
        console.error("Error adding ticket type:", error);
        notify.error("Failed to add ticket type");
      }
    }
  },

  renderShowtimes() {
    const container = $("#showtimesContainer");
    container.empty();

    if (this.showtimes.length === 0) {
      const selectedVenueId = $("#venueSelect").val();
      const hasVenue = selectedVenueId && selectedVenueId !== "Select venue...";

      if (!hasVenue) {
        container.html(`
          <div class="bg-gradient-to-br from-yellow-50 to-orange-50 border-2 border-dashed border-yellow-300 rounded-lg p-8 text-center">
            <div class="inline-flex items-center justify-center w-16 h-16 bg-yellow-100 rounded-full mb-4">
              <i class="fas fa-exclamation-triangle text-2xl text-yellow-600"></i>
            </div>
            <h3 class="text-lg font-semibold text-gray-900 mb-2">Venue Required</h3>
            <p class="text-sm text-gray-600 mb-4 max-w-md mx-auto">
              Please select a venue above before adding showtimes. The venue determines seating capacity and layout.
            </p>
            <div class="flex items-center justify-center gap-2 text-xs text-gray-500">
              <div class="flex items-center gap-1">
                <span class="w-6 h-6 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-xs">1</span>
                <span>Select venue</span>
              </div>
              <i class="fas fa-arrow-right text-gray-400"></i>
              <div class="flex items-center gap-1">
                <span class="w-6 h-6 rounded-full bg-gray-200 text-gray-500 flex items-center justify-center font-bold text-xs">2</span>
                <span>Add showtime</span>
              </div>
              <i class="fas fa-arrow-right text-gray-400"></i>
              <div class="flex items-center gap-1">
                <span class="w-6 h-6 rounded-full bg-gray-200 text-gray-500 flex items-center justify-center font-bold text-xs">3</span>
                <span>Set pricing</span>
              </div>
            </div>
          </div>
        `);
      } else {
        container.html(`
          <div class="bg-gradient-to-br from-indigo-50 to-blue-50 border-2 border-dashed border-indigo-200 rounded-lg p-8 text-center">
            <div class="inline-flex items-center justify-center w-16 h-16 bg-indigo-100 rounded-full mb-4">
              <i class="fas fa-calendar-plus text-2xl text-indigo-600"></i>
            </div>
            <h3 class="text-lg font-semibold text-gray-900 mb-2">Ready to Add Showtimes</h3>
            <p class="text-sm text-gray-600 mb-4 max-w-md mx-auto">
              Click "Add Showtime" above to create your first performance date and configure pricing tiers.
            </p>
            <div class="flex items-center justify-center gap-2 text-xs text-gray-500">
              <div class="flex items-center gap-1">
                <i class="fas fa-check-circle text-green-500"></i>
                <span>Venue selected</span>
              </div>
              <i class="fas fa-arrow-right text-gray-400"></i>
              <div class="flex items-center gap-1">
                <span class="w-6 h-6 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-xs">2</span>
                <span>Add showtime</span>
              </div>
              <i class="fas fa-arrow-right text-gray-400"></i>
              <div class="flex items-center gap-1">
                <span class="w-6 h-6 rounded-full bg-gray-200 text-gray-500 flex items-center justify-center font-bold text-xs">3</span>
                <span>Set pricing</span>
              </div>
            </div>
          </div>
        `);
      }
      return;
    }

    this.showtimes.forEach((showtime, index) => {
      const hasPricing = showtime.pricing?.sections?.length > 0;
      const pricingCount = showtime.pricing?.sections?.length || 0;

      const showtimeHTML = `
        <div class="bg-white p-6 rounded-lg border-2 ${hasPricing ? "border-indigo-200" : "border-gray-200"} shadow-sm hover:shadow-md transition-all" data-showtime-index="${index}">
          <div class="flex justify-between items-center mb-4">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center">
                <span class="font-bold text-indigo-600">${index + 1}</span>
              </div>
              <div>
                <h4 class="font-semibold text-gray-900">Showtime ${index + 1}</h4>
                <p class="text-xs text-gray-500">Configure date, time and pricing</p>
              </div>
              ${hasPricing ? `
                <div class="flex items-center gap-1 px-2 py-1 bg-green-100 text-green-700 rounded-full text-xs font-medium">
                  <i class="fas fa-check-circle"></i>
                  <span>${pricingCount} tier${pricingCount > 1 ? "s" : ""}</span>
                </div>
              ` : `
                <div class="flex items-center gap-1 px-2 py-1 bg-yellow-100 text-yellow-700 rounded-full text-xs font-medium">
                  <i class="fas fa-exclamation-circle"></i>
                  <span>No pricing</span>
                </div>
              `}
            </div>
            <button type="button" class="remove-showtime px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors" data-index="${index}">
              <i class="fas fa-trash mr-1"></i> Remove
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-2">Date & Time <span class="text-red-500">*</span></label>
              <input type="datetime-local" class="showtime-datetime w-full px-4 py-2 border border-gray-300 rounded-lg text-black focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                value="${showtime.dateTime ? dayjs(showtime.dateTime).format("YYYY-MM-DDTHH:mm") : ""}" required />
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-2">
                Total Seats
                <i class="fas fa-info-circle text-gray-400 ml-1 text-xs" title="Auto-calculated from venue capacity"></i>
              </label>
              <div class="relative">
                <input type="number" class="showtime-total-seats w-full px-4 py-2 bg-gray-50 border border-gray-300 rounded-lg text-gray-700 cursor-not-allowed"
                  value="${showtime.totalSeats || 200}" readonly disabled />
                <div class="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                  <i class="fas fa-lock text-gray-400 text-xs"></i>
                </div>
              </div>
              <p class="text-xs text-gray-500 mt-1">
                <i class="fas fa-building mr-1"></i>From venue capacity
              </p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-2">
                Available Seats
                <i class="fas fa-info-circle text-gray-400 ml-1 text-xs" title="Updates automatically based on bookings"></i>
              </label>
              <div class="relative">
                <input type="number" class="showtime-available-seats w-full px-4 py-2 bg-gray-50 border border-gray-300 rounded-lg text-gray-700 cursor-not-allowed"
                  value="${showtime.availableSeats || showtime.totalSeats || 200}" readonly disabled />
                <div class="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                  <i class="fas fa-lock text-gray-400 text-xs"></i>
                </div>
              </div>
              <p class="text-xs text-gray-500 mt-1">
                <i class="fas fa-sync-alt mr-1"></i>Updates with bookings
              </p>
            </div>
          </div>

          <div class="border-t pt-4 mt-4">
            ${this.renderPricingSections(showtime, index)}
          </div>
        </div>
      `;
      container.append(showtimeHTML);
    });

    $(".remove-showtime").on("click", (e) => {
      const index = $(e.currentTarget).data("index");
      this.removeShowtime(index);
    });

    $(".showtime-datetime").on("change", (e) => {
      const index = $(e.currentTarget)
        .closest("[data-showtime-index]")
        .data("showtime-index");
      this.showtimes[index].dateTime = $(e.currentTarget).val();
    });

    // Total Seats and Available Seats are now auto-calculated from venue
    // No manual input handlers needed

    $(".add-section-btn").on("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const showtimeIndex = $(e.currentTarget).data("showtime");
      this.addPricingSection(showtimeIndex);
    });

    $(".add-first-section-btn").on("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const showtimeIndex = $(e.currentTarget).data("showtime");
      this.addPricingSection(showtimeIndex);
    });

    $(".add-custom-ticket-type-btn").on("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const showtimeIndex = $(e.currentTarget).data("showtime");
      this.addCustomTicketType(showtimeIndex);
    });

    $(".remove-section-btn").on("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const showtimeIndex = $(e.currentTarget).data("showtime");
      const sectionIndex = $(e.currentTarget).data("section");
      this.removePricingSection(showtimeIndex, sectionIndex);
    });

    $(".section-name").on("input", (e) => {
      const showtimeIndex = $(e.currentTarget).data("showtime");
      const sectionIndex = $(e.currentTarget).data("section");
      if (this.showtimes[showtimeIndex]?.pricing?.sections[sectionIndex]) {
        this.showtimes[showtimeIndex].pricing.sections[sectionIndex].section =
          $(e.currentTarget).val();
      }
    });

    $(".section-tier").on("change", (e) => {
      const showtimeIndex = $(e.currentTarget).data("showtime");
      const sectionIndex = $(e.currentTarget).data("section");
      if (this.showtimes[showtimeIndex]?.pricing?.sections[sectionIndex]) {
        this.showtimes[showtimeIndex].pricing.sections[sectionIndex].tier = $(
          e.currentTarget
        ).val();
      }
    });

    $(".section-base-price").on("input", (e) => {
      const showtimeIndex = $(e.currentTarget).data("showtime");
      const sectionIndex = $(e.currentTarget).data("section");
      if (this.showtimes[showtimeIndex]?.pricing?.sections[sectionIndex]) {
        this.showtimes[showtimeIndex].pricing.sections[sectionIndex].basePrice =
          parseFloat($(e.currentTarget).val()) || 0;
      }
    });
  },

  async customizeSeatLayout(showtimeIndex) {
    const showtime = this.showtimes[showtimeIndex];
    const currentLayout = showtime.seatLayout || DEFAULT_SEAT_LAYOUT;

    const result = await Swal.fire({
      title:
        "<i class=\"fas fa-chair text-indigo-600 mr-2\"></i>Customize Seat Layout",
      html: SeatLayoutCustomizer.createDialog(currentLayout),
      width: "700px",
      showCancelButton: true,
      confirmButtonColor: SwalColors.primary,
      cancelButtonColor: SwalColors.cancel,
      confirmButtonText: "<i class=\"fas fa-check mr-1\"></i>Apply Layout",
      cancelButtonText: "<i class=\"fas fa-times mr-1\"></i>Cancel",
      didOpen: () => {
        SeatLayoutCustomizer.setupEventHandlers();
      },
      preConfirm: () => {
        const validation = SeatLayoutCustomizer.validateAndGetValues();
        if (!validation.valid) {
          Swal.showValidationMessage(validation.message);
          return false;
        }
        return validation.data;
      },
    });

    if (result.isConfirmed) {
      this.showtimes[showtimeIndex].seatLayout = result.value;
      $(`#seatPlan_${showtimeIndex}`).html(
        this.renderSeatPlanSVG(this.showtimes[showtimeIndex], showtimeIndex)
      );
      notify.success(
        `Seat layout updated! ${result.value.rows} rows × ${result.value.seatsPerRow
        } seats = ${result.value.rows * result.value.seatsPerRow} total seats`
      );
    }
  },

  async editSeats(showtimeIndex) {
    const showtimes = this.showtimes;
    const showtime = showtimes[showtimeIndex];
    if (!showtime) {return;}
    const performance = this.currentPerformance;
    const listState = this._loadState;
    const sourceDetails = showtime.seatDetails;
    const sourceLayout = showtime.seatLayout;
    const previewId = `seatPlan_${showtimeIndex}`;
    const preview = document.getElementById(previewId);
    const layout = showtime.seatLayout || DEFAULT_SEAT_LAYOUT;
    const draft = sourceDetails ? { ...sourceDetails } :
      this.initializeSeatDetails(layout.rows, layout.seatsPerRow);
    const hasCurrentShowtime = () => this.currentPerformance === performance &&
      this._loadState === listState && this.showtimes === showtimes &&
      showtimes[showtimeIndex] === showtime && showtime.seatDetails === sourceDetails &&
      showtime.seatLayout === sourceLayout && document.getElementById(previewId) === preview;

    const sections = showtime.pricing?.sections || [];
    let selectedSeats = [];
    let $popup = null;
    let tooltipCleanup = null;
    let closed = false;
    const namespace = `.showtimeSeatEditor${++nextSeatEditorId}`;
    const releaseTooltip = () => {
      const cleanup = tooltipCleanup;
      tooltipCleanup = null;
      cleanup?.();
    };
    const cleanup = () => {
      closed = true;
      $popup?.off(namespace);
      releaseTooltip();
    };

    const result = await Swal.fire({
      title: "<i class=\"fas fa-chair text-green-600 mr-2\"></i>Edit Seats",
      html: `
        <div class="text-left p-4 text-gray-900">
          <div class="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4">
            <div class="flex items-center justify-between mb-2">
              <div class="text-sm font-semibold text-gray-800">
                <i class="fas fa-info-circle text-blue-600 mr-1"></i>Selection Mode
              </div>
              <div class="flex gap-2">
                <button type="button" id="select-all-btn" class="px-2 py-1 text-xs bg-blue-500 text-white rounded hover:bg-blue-600">
                  <i class="fas fa-check-double mr-1"></i>Select All
                </button>
                <button type="button" id="clear-selection-btn" class="px-2 py-1 text-xs bg-gray-400 text-white rounded hover:bg-gray-500">
                  <i class="fas fa-times mr-1"></i>Clear
                </button>
              </div>
            </div>
            <p class="text-xs text-gray-600">Click seats to select. Selected: <span id="selected-count" class="font-bold text-blue-600">0</span></p>
          </div>

          <div class="bg-gray-50 rounded-lg p-4 mb-4 overflow-auto" style="max-height: 400px;">
            <div id="interactive-seat-map" class="flex justify-center">
            </div>
          </div>

          <div class="bg-gray-50 rounded-lg p-4 mb-4">
            <h4 class="text-sm font-semibold text-gray-800 mb-3">
              <i class="fas fa-paint-brush text-indigo-600 mr-1"></i>Modify Selected Seats
            </h4>

            <div class="grid grid-cols-2 gap-4">
              <div class="col-span-2">
                <label class="block text-xs font-medium text-gray-700 mb-1">Seat Type</label>
                <select id="seat-type" class="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg">
                  <option value="">- No Change -</option>
                  <optgroup label="System Status">
                    <option value="available">Available</option>
                    <option value="blocked">Blocked</option>
                  </optgroup>
                  ${sections.length > 0
          ? `
                  <optgroup label="Pricing Sections">
                    ${sections
            .map(
              (s, idx) =>
                `<option value="section-${idx}" data-section-index="${idx}">${s.section} (${s.sectionCode})</option>`
            )
            .join("")}
                  </optgroup>
                  `
          : ""
        }
                </select>
              </div>

              <div>
                <label class="block text-xs font-medium text-gray-700 mb-1">
                  <i class="fas fa-wheelchair mr-1"></i>Accessibility Category
                </label>
                <select id="seat-category" class="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg">
                  <option value="">- No Change -</option>
                  <option value="wheelchair">Wheelchair Accessible</option>
                  <option value="assisted-listening">Assisted Listening</option>
                  <option value="restricted-view">Restricted View</option>
                  <option value="extra-legroom">Extra Legroom</option>
                </select>
              </div>

              <div>
                <label class="block text-xs font-medium text-gray-700 mb-1">
                  <i class="fas fa-user-friends mr-1"></i>Companion Seat
                </label>
                <input type="text" id="seat-companion" placeholder="e.g., A2" class="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg">
              </div>
            </div>

            <div class="mt-3">
              <label class="block text-xs font-medium text-gray-700 mb-1">
                <i class="fas fa-sticky-note mr-1"></i>Notes
              </label>
              <textarea id="seat-notes" rows="2" placeholder="Add any special notes for these seats..." class="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"></textarea>
            </div>

            <button type="button" id="apply-changes-btn" class="w-full mt-3 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors">
              <i class="fas fa-check mr-2"></i>Apply to Selected Seats
            </button>
          </div>

          ${SeatMap.createLegend(sections, true)}
        </div>
      `,
      width: "800px",
      showCancelButton: true,
      confirmButtonColor: SwalColors.success,
      cancelButtonColor: SwalColors.cancel,
      confirmButtonText: "<i class=\"fas fa-save mr-1\"></i>Save Changes",
      cancelButtonText: "<i class=\"fas fa-times mr-1\"></i>Cancel",
      didOpen: (popup) => {
        if (closed) {return;}
        $popup = $(popup);
        const map = popup.querySelector("#interactive-seat-map");
        const isCurrent = () => !closed && popup.isConnected && map?.isConnected &&
          popup.querySelector("#interactive-seat-map") === map;
        const renderInteractiveMap = () => {
          if (!isCurrent()) {return;}
          releaseTooltip();
          const mapHTML = this.generateInteractiveSeatMap(
            layout.rows,
            layout.seatsPerRow,
            draft,
            selectedSeats
          );
          $(map).html(mapHTML);
          const svg = map.querySelector("svg");
          if (svg) {tooltipCleanup = attachSeatTooltipListeners(svg);}
        };

        $popup.on(`click${namespace}`, "#interactive-seat-map .interactive-seat", function (e) {
          if (!isCurrent()) {return;}
          e.stopPropagation();
          const $seatElement = $(e.target).closest(".interactive-seat");
          if (!$seatElement.length) {return;}

          const seatId = $seatElement.data("seat-id");
          const index = selectedSeats.indexOf(seatId);

          if (index > -1) {
            selectedSeats.splice(index, 1);
          } else {
            selectedSeats.push(seatId);
          }

          $popup.find("#selected-count").text(selectedSeats.length);
          renderInteractiveMap();
        });

        renderInteractiveMap();

        $popup.on(`click${namespace}`, "#select-all-btn", () => {
          if (!isCurrent()) {return;}
          selectedSeats = [];
          for (let row = 0; row < layout.rows; row++) {
            for (let seat = 0; seat < layout.seatsPerRow; seat++) {
              const rowLetter = String.fromCharCode(65 + row);
              const seatNumber = seat + 1;
              selectedSeats.push(`${rowLetter}${seatNumber}`);
            }
          }
          $popup.find("#selected-count").text(selectedSeats.length);
          renderInteractiveMap();
        });

        $popup.on(`click${namespace}`, "#clear-selection-btn", () => {
          if (!isCurrent()) {return;}
          selectedSeats = [];
          $popup.find("#selected-count").text(0);
          renderInteractiveMap();
        });

        $popup.on(`click${namespace}`, "#apply-changes-btn", () => {
          if (!isCurrent()) {return;}
          if (selectedSeats.length === 0) {
            notify.warning("Please select at least one seat");
            return;
          }

          const $typeSelectEl = $popup.find("#seat-type");
          const seatType = $typeSelectEl.val();
          if (seatType === "reserved" || seatType === "booked") {
            notify.warning("Reserved and booked seats come from bookings, not seat configuration");
            return;
          }
          const category = $popup.find("#seat-category").val();
          const companion = $popup.find("#seat-companion").val().trim();
          const notes = $popup.find("#seat-notes").val().trim();

          if (!seatType && !category && !companion && !notes) {
            notify.warning("Please make at least one change to apply");
            return;
          }

          selectedSeats.forEach((seatId) => {
            const detail = { ...draft[seatId] };

            if (seatType) {
              const $selectedOption = $typeSelectEl.find("option:selected");
              const sectionIndex = $selectedOption.data("section-index");

              if (sectionIndex !== "" && sectionIndex !== undefined) {
                detail.status = "assigned";
                detail.sectionIndex = parseInt(sectionIndex);
                delete detail.section;
              } else {
                detail.status = seatType;
                delete detail.sectionIndex;
                delete detail.section;
              }
            }

            if (category) {
              detail.category = category;
            }
            if (companion) {
              detail.companion = companion.toUpperCase();
            }
            if (notes) {
              detail.notes = notes;
            }
            draft[seatId] = detail;
          });

          notify.success(`Applied changes to ${selectedSeats.length} seat(s)`);
          selectedSeats = [];
          $popup.find("#selected-count").text(0);
          $popup.find("#seat-type").val("");
          $popup.find("#seat-category").val("");
          $popup.find("#seat-companion").val("");
          $popup.find("#seat-notes").val("");
          renderInteractiveMap();
        });
      },
      willClose: cleanup,
      preConfirm: () => ({ seatDetails: draft }),
    }).finally(cleanup);

    if (result.isConfirmed && hasCurrentShowtime()) {
      if (preview) {
        $(preview).html(this.renderSeatPlanSVG({ ...showtime, seatDetails: draft }, showtimeIndex));
      }
      showtime.seatDetails = draft;
      notify.success("Seat configuration saved successfully!");
    }
  },

  initializeSeatDetails(rows, seatsPerRow) {
    return initializeSeatDetails(rows, seatsPerRow);
  },

  getSeatColorForShowtime(seatDetail, showtime) {
    if (seatDetail.sectionIndex !== undefined) {
      return getSectionColor(seatDetail.sectionIndex);
    }

    return getSeatStatusColor(seatDetail.status);
  },

  generateInteractiveSeatMap(rows, seats, seatDetails, selectedSeats) {
    return SeatMap.generateInteractive(
      rows,
      seats,
      seatDetails,
      selectedSeats,
      (seatDetail) => this.getSeatColorForShowtime(seatDetail)
    );
  },

  generatePreviewSVG(rows, seats) {
    return SeatMap.generateSimplePreview(rows, seats);
  },

  renderSeatPlanSVG(showtime, showtimeIndex) {
    const layout = this.getSeatLayout(showtime);
    const sections = showtime.pricing?.sections || [];
    const seatDetails = { ...(showtime.seatDetails || {}) };

    const bookings = storage.getItem("bookings", []);
    const showtimeBookings = bookings.filter(
      (b) => b.showtimeId === showtime.id && b.status !== "cancelled"
    );

    showtimeBookings.forEach((booking) => {
      if (booking.seats && Array.isArray(booking.seats)) {
        booking.seats.forEach((seat) => {
          const seatId =
            typeof seat === "string"
              ? seat
              : seat.fullId || seat.seatId || seat;
          if (seatId) {
            seatDetails[seatId] = {
              ...seatDetails[seatId],
              status: "reserved",
              bookingId: booking.id,
              customerName: booking.customerInfo?.name || booking.userName,
            };
          }
        });
      }
    });

    return SeatMap.createSeatPlanWithStats(
      layout.rows,
      layout.seatsPerRow,
      seatDetails,
      sections
    );
  },

  renderPricingSections(showtime, showtimeIndex) {
    const sections = showtime.pricing?.sections || [];

    let html = `
      <div class="flex justify-between items-center mb-4">
        <div class="flex-1">
          <h5 class="text-sm font-semibold text-gray-900 flex items-center gap-2">
            <i class="fas fa-layer-group text-indigo-600"></i>
            Price Tiers
          </h5>
          <p class="text-xs text-gray-500 mt-1">
            Create pricing tiers for different seating areas (e.g., Orchestra $100, Balcony $75, Gallery $50)
          </p>
        </div>
        <div class="flex gap-2">
          <button type="button" class="add-custom-ticket-type-btn text-sm px-3 py-2 bg-green-50 text-green-700 border border-green-200 rounded-lg hover:bg-green-100 transition-colors" data-showtime="${showtimeIndex}" title="Add special ticket types like Student, Senior, Group">
            <i class="fas fa-ticket-alt mr-1"></i>New Ticket Type
          </button>
          <button type="button" class="add-section-btn text-sm px-3 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors shadow-sm" data-showtime="${showtimeIndex}">
            <i class="fas fa-plus mr-1"></i>Add Price Tier
          </button>
        </div>
      </div>
    `;

    if (sections.length === 0) {
      html += `
        <div class="bg-gradient-to-br from-indigo-50 to-blue-50 border-2 border-dashed border-indigo-200 rounded-lg p-8 text-center">
          <div class="inline-flex items-center justify-center w-16 h-16 bg-indigo-100 rounded-full mb-4">
            <i class="fas fa-layer-group text-2xl text-indigo-600"></i>
          </div>
          <h3 class="text-lg font-semibold text-gray-900 mb-2">No Price Tiers Yet</h3>
          <p class="text-sm text-gray-600 mb-2 max-w-md mx-auto">
            Create price tiers to organize your seating by area and price point
          </p>
          <p class="text-xs text-gray-500 mb-6 max-w-md mx-auto">
            <strong>Example:</strong> Orchestra ($150), Mezzanine ($100), Balcony ($75)
          </p>
          <button type="button" class="add-section-btn inline-flex items-center px-5 py-2.5 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors shadow-sm hover:shadow-md" data-showtime="${showtimeIndex}">
            <i class="fas fa-plus mr-2"></i>Create First Price Tier
          </button>
        </div>
      `;
      return html;
    }

    sections.forEach((section, sectionIndex) => {
      html += `
        <div class="bg-white p-4 rounded-lg border border-gray-200 hover:border-indigo-300 transition-all" data-section-index="${sectionIndex}">
          <div class="flex justify-between items-start mb-3">
            <div class="flex items-center gap-3 flex-1">
              <div class="w-10 h-10 rounded-lg ${getTierBadge(
        section.tier
      )} flex items-center justify-center font-bold">
                ${String.fromCharCode(65 + sectionIndex)}
              </div>
              <div class="flex-1">
                <label class="block text-xs font-medium text-gray-600 mb-1">Tier Name</label>
                <input type="text" class="section-name text-base font-semibold text-gray-900 border border-gray-300 rounded-lg px-3 py-2 w-full focus:ring-2 focus:ring-indigo-500"
                  value="${escapeHtml(section.section)}"
                  placeholder="e.g., Orchestra, Balcony, Gallery"
                  data-showtime="${showtimeIndex}"
                  data-section="${sectionIndex}">
              </div>
            </div>
            <button type="button" class="remove-section-btn text-red-600 hover:bg-red-50 rounded-lg p-2 transition-colors"
              data-showtime="${showtimeIndex}"
              data-section="${sectionIndex}"
              title="Remove this price tier">
              <i class="fas fa-trash-alt"></i>
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-2">Tier</label>
              <select class="section-tier w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                data-showtime="${showtimeIndex}"
                data-section="${sectionIndex}">
                ${TIER_OPTIONS.map(
        (tier) =>
          `<option value="${tier}" ${section.tier === tier ? "selected" : ""
          }>${tier.charAt(0).toUpperCase() + tier.slice(1)}</option>`
      ).join("")}
              </select>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-2">Base Price (HKD) <span class="text-red-500">*</span></label>
              <div class="relative">
                <span class="absolute left-3 top-3 text-gray-500">$</span>
                <input type="number" class="section-base-price w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                  value="${escapeHtml(section.basePrice || "")}"
                  placeholder="500"
                  min="0"
                  step="10"
                  required
                  data-showtime="${showtimeIndex}"
                  data-section="${sectionIndex}">
              </div>
            </div>
          </div>

        <div class="bg-gray-50 rounded-lg p-3 mt-3">${sectionIndex === 0 &&
          (this.ticketTypes || []).some(
            (t) => t.id && SYSTEM_TICKET_TYPE_IDS.includes(t.id)
          )
          ? `
            <div class="bg-blue-50 border border-blue-200 rounded-lg p-2.5 mb-3 flex items-start gap-2">
              <i class="fas fa-info-circle text-blue-600 mt-0.5 text-sm"></i>
              <div class="flex-1">
                <p class="text-xs leading-relaxed text-blue-900">
                  <strong>Default ticket types</strong> - Customize in <a href="/admin/settings" data-link class="underline hover:text-blue-700">Settings</a>
                </p>
              </div>
            </div>
          `
          : ""
        }
          <div class="text-xs font-semibold text-gray-600 mb-3 flex items-center justify-between">
            <div class="flex items-center">
              <i class="fas fa-dollar-sign text-green-600 mr-1"></i>
              Pricing (${(this.ticketTypes || []).length} ticket types)
            </div>
            <a href="/admin/settings" data-link class="text-indigo-600 hover:text-indigo-800 text-xs font-normal flex items-center gap-1">
              <i class="fas fa-cog"></i>
              Manage Types
            </a>
          </div>
          <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            ${(this.ticketTypes || [])
          .map(
            (type) => `
              <div class="bg-white rounded-lg p-2 border border-gray-200 hover:border-indigo-300 transition-colors">
                <label class="block text-xs font-medium text-gray-700 mb-1 truncate" title="${escapeHtml(type.name)
              }">
                  ${escapeHtml(type.name)}
                  ${!SYSTEM_TICKET_TYPE_IDS.includes(type.id)
                ? "<i class=\"fas fa-star text-yellow-500 text-[8px] ml-1\" title=\"Custom type\"></i>"
                : ""
              }
                </label>
                <div class="relative">
                  <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                  <input type="number"
                    class="section-price w-full pl-7 pr-2 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    data-showtime="${showtimeIndex}"
                    data-section="${sectionIndex}"
                    data-ticket-type="${escapeHtml(type.name)}"
                    value="${escapeHtml(section.prices?.[type.name] || "")}"
                    placeholder="0.00"
                    min="0"
                    step="0.01" />
                </div>
              </div>
            `
          )
          .join("")}
          </div>
        </div>
      </div>
    `;
    });

    return html;
  },

  initializeFormValidation() {
    const touchedFields = new Set();

    const validateField = ($field) => {
      const fieldId = $field.attr("id") || $field.attr("name");

      if (!touchedFields.has(fieldId)) {
        return true;
      }

      const isValid = $field[0].checkValidity();

      if (isValid) {
        $field.removeClass("border-red-500 ring-red-500")
              .addClass("border-gray-300");
        $field.next(".validation-error").remove();
      } else {
        $field.removeClass("border-gray-300")
              .addClass("border-red-500 ring-red-500");

        if (!$field.next(".validation-error").length) {
          const errorMsg = $field[0].validationMessage || "This field is required";
          $field.after(`<p class="validation-error text-xs text-red-600 mt-1"><i class="fas fa-exclamation-circle mr-1"></i>${errorMsg}</p>`);
        }
      }

      return isValid;
    };

    $("#performanceModal").on("blur change", "input[required], select[required], textarea[required]", function() {
      const fieldId = $(this).attr("id") || $(this).attr("name");
      if (fieldId) {
        touchedFields.add(fieldId);
        validateField($(this));
      }
    });

    // Clear validation on input
    $("#performanceModal").on("input", "input, select, textarea", function() {
      const $field = $(this);
      const fieldId = $field.attr("id") || $field.attr("name");

      if (touchedFields.has(fieldId)) {
        validateField($field);
      }
    });

    $("#performanceForm").on("submit", function(e) {
      let isValid = true;

      $(this).find("input[required], select[required], textarea[required]").each(function() {
        const fieldId = $(this).attr("id") || $(this).attr("name");
        touchedFields.add(fieldId);
        if (!validateField($(this))) {
          isValid = false;
        }
      });

      if (!isValid) {
        e.preventDefault();
        e.stopImmediatePropagation();
        notify.error("Please fill in all required fields correctly");

        // Scroll to first error
        const $firstError = $(".border-red-500").first();
        if ($firstError.length) {
          $firstError[0].scrollIntoView({ behavior: "smooth", block: "center" });
          setTimeout(() => $firstError.focus(), 300);
        }

        return false;
      }
    });
  },
};
