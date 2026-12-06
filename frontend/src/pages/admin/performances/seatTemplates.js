import Swal from "sweetalert2";
import {
  createTemplateSelector,
  initTemplateSelector,
  createZoneEditor,
  showZoneEditorDialog,
} from "@components/index.js";
import { templateService, venueService } from "@services/index.js";
import { initializeSeatDetails } from "@utils/booking/seatUtils.js";
import {
  SwalColors,
} from "@utils/colors.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";

const DEFAULT_SEAT_LAYOUT = {
  rows: 5,
  seatsPerRow: 8,
};

const TIER_OPTIONS = ["vip", "premium", "standard", "economy"];

const SEAT_STATUS_OPTIONS = {
  available: "Available",
  blocked: "Blocked",
  reserved: "Reserved",
};

const ACCESSIBILITY_CATEGORIES = {
  wheelchair: "Wheelchair Accessible",
  "assisted-listening": "Assisted Listening",
  "restricted-view": "Restricted View",
  "extra-legroom": "Extra Legroom",
};

const DEFAULT_IMAGE_PATH = "/img/default-performance.jpg";

export const seatTemplateMethods = {
  async loadSeatTemplate(showtimeIndex) {
    const templateSelectorHtml = await createTemplateSelector();

    const result = await Swal.fire({
      title: "Load Seat Layout Template",
      html: templateSelectorHtml,
      width: "900px",
      showCancelButton: true,
      showConfirmButton: false,
      didOpen: () => {
        initTemplateSelector(async (templateId) => {
          const template = await templateService.getById(templateId);
          if (template) {
            this.showtimes[showtimeIndex].seatLayout = template.layout;
            this.showtimes[showtimeIndex].seatDetails = JSON.parse(
              JSON.stringify(template.seatDetails)
            );

            $(`#seatPlan_${showtimeIndex}`).html(
              this.renderSeatPlanSVG(
                this.showtimes[showtimeIndex],
                showtimeIndex
              )
            );

            Swal.close();
            notify.success(`Template "${template.name}" loaded successfully!`);
          }
        });
      },
    });
  },

  async saveSeatTemplate(showtimeIndex) {
    const showtime = this.showtimes[showtimeIndex];
    const layout = showtime.seatLayout || DEFAULT_SEAT_LAYOUT;
    const seatDetails =
      showtime.seatDetails ||
      this.initializeSeatDetails(layout.rows, layout.seatsPerRow);

    const result = await Swal.fire({
      title: "Save as Template",
      html: `
        <div class="text-left space-y-4 text-gray-900">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">Template Name *</label>
            <input type="text" id="templateName" class="swal2-input w-full" placeholder="e.g., Standard Theater Layout">
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">Description</label>
            <textarea id="templateDescription" class="swal2-textarea w-full" placeholder="Describe this layout..."></textarea>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">Tags (comma-separated)</label>
            <input type="text" id="templateTags" class="swal2-input w-full" placeholder="e.g., Theater, Medium, Standard">
          </div>

          <div class="bg-gray-50 rounded-lg p-3">
            <div class="text-sm text-gray-700">
              <div>Rows: <span class="font-semibold">${layout.rows}</span></div>
              <div>Seats per row: <span class="font-semibold">${layout.seatsPerRow
        }</span></div>
              <div>Total seats: <span class="font-semibold">${layout.rows * layout.seatsPerRow
        }</span></div>
            </div>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: "Save Template",
      preConfirm: () => {
        const name = $("#templateName").val().trim();
        const description = $("#templateDescription").val().trim();
        const tagsStr = $("#templateTags").val().trim();
        const tags = tagsStr
          ? tagsStr
            .split(",")
            .map((t) => t.trim())
            .filter((t) => t)
          : [];

        if (!name) {
          Swal.showValidationMessage("Please enter a template name");
          return false;
        }

        return { name, description, tags };
      },
    });

    if (result.isConfirmed) {
      try {
        await templateService.saveTemplate(
          result.value.name,
          result.value.description,
          layout,
          seatDetails,
          result.value.tags
        );
        notify.success("Template saved successfully!");
      } catch (error) {
        console.error("Error saving template:", error);
        notify.error("Failed to save template");
      }
    }
  },

  async autoPopulateFromVenue(showtimeIndex) {
    const showtime = this.showtimes[showtimeIndex];
    const venueId = showtime.venue;

    if (!venueId) {
      notify.error("Please select a venue first");
      return;
    }

    const venue = await venueService.getById(venueId);

    if (
      !venue ||
      !venue.layout ||
      !venue.layout.sections ||
      venue.layout.sections.length === 0
    ) {
      notify.error("This venue does not have a defined layout");
      return;
    }

    let totalRows = 0;
    let maxSeatsPerRow = 0;

    venue.layout.sections.forEach((section) => {
      totalRows += section.rows;
      maxSeatsPerRow = Math.max(maxSeatsPerRow, section.seatsPerRow);
    });

    const previewHtml = `
      <div class="text-left space-y-4">
        <div class="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h4 class="font-semibold text-blue-900 mb-2">
            <i class="fas fa-building mr-2"></i>${escapeHtml(venue.name)}
          </h4>
          <div class="text-sm text-blue-800">
            <div>Total capacity: <span class="font-semibold">${venue.capacity || venueService.calculateCapacity(venue.layout)
      }</span> seats</div>
            <div>Sections: <span class="font-semibold">${venue.layout.sections.length
      }</span></div>
          </div>
        </div>

        <div>
          <h4 class="font-semibold text-gray-900 mb-2">Sections:</h4>
          <div class="space-y-2">
            ${venue.layout.sections
        .map(
          (section) => `
              <div class="bg-gray-50 rounded p-3 text-sm">
                <div class="font-semibold text-gray-900">${escapeHtml(section.name)}</div>
                <div class="text-gray-600">
                  ${section.rows} rows × ${section.seatsPerRow} seats = ${section.rows * section.seatsPerRow
            } total
                  <span class="ml-2 px-2 py-1 bg-indigo-100 text-indigo-800 rounded-full text-xs">${section.tier
            }</span>
                </div>
              </div>
            `
        )
        .join("")}
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 mb-2">Action</label>
          <select id="populateAction" class="swal2-select w-full">
            <option value="replace">Replace existing layout</option>
            <option value="merge">Merge with existing (add rows)</option>
          </select>
        </div>

        <div class="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          <p class="text-sm text-yellow-800">
            <i class="fas fa-exclamation-triangle mr-2"></i>
            This will populate the seat layout with ${totalRows} rows and up to ${maxSeatsPerRow} seats per row based on the venue's configuration.
          </p>
        </div>
      </div>
    `;

    const result = await Swal.fire({
      title: "Auto-Populate from Venue",
      html: previewHtml,
      width: "700px",
      showCancelButton: true,
      confirmButtonText: "Apply Layout",
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      const action = $("#populateAction").val();

      if (action === "replace") {
        this.showtimes[showtimeIndex].seatLayout = {
          rows: totalRows,
          seatsPerRow: maxSeatsPerRow,
        };
        this.showtimes[showtimeIndex].seatDetails = this.initializeSeatDetails(
          totalRows,
          maxSeatsPerRow
        );
      } else {
        const currentLayout = showtime.seatLayout || {
          rows: 0,
          seatsPerRow: 0,
        };
        this.showtimes[showtimeIndex].seatLayout = {
          rows: currentLayout.rows + totalRows,
          seatsPerRow: Math.max(currentLayout.seatsPerRow, maxSeatsPerRow),
        };

        const newSeatDetails = this.initializeSeatDetails(
          currentLayout.rows + totalRows,
          Math.max(currentLayout.seatsPerRow, maxSeatsPerRow)
        );

        this.showtimes[showtimeIndex].seatDetails = {
          ...(showtime.seatDetails || {}),
          ...newSeatDetails,
        };
      }

      $(`#seatPlan_${showtimeIndex}`).html(
        this.renderSeatPlanSVG(this.showtimes[showtimeIndex], showtimeIndex)
      );

      notify.success(`Seat layout populated from venue "${venue.name}"!`);
    }
  },

  async manageZones(showtimeIndex) {
    const showtime = this.showtimes[showtimeIndex];
    const pricingSections = showtime.pricing?.sections || [];

    if (pricingSections.length === 0) {
      notify.error("Please add pricing sections first");
      return;
    }

    if (!showtime.pricingZones) {
      showtime.pricingZones = [];
    }

    const zonesHtml = createZoneEditor(showtime.pricingZones, pricingSections);

    const result = await Swal.fire({
      title:
        "<i class=\"fas fa-layer-group text-orange-600 mr-2\"></i>Manage Pricing Zones",
      html: zonesHtml,
      width: "800px",
      showCancelButton: true,
      confirmButtonText: "Save Zones",
      didOpen: () => {
        $("#addZoneBtn").on("click", () => {
          showZoneEditorDialog(
            showtime.pricingZones,
            pricingSections,
            (newZone) => {
              showtime.pricingZones.push({
                ...newZone,
                id: Date.now(),
              });

              $("#zonesList").html(
                showtime.pricingZones.length === 0
                  ? "<p class=\"text-gray-500 text-sm\">No zones defined. Click \"Add Zone\" to create your first pricing zone.</p>"
                  : showtime.pricingZones
                    .map((zone, index) => {
                      const colorClass = zone.color.replace("#", "");
                      return `
                  <div class="zone-item border border-gray-300 rounded-lg p-4" data-zone-index="${index}">
                    <div class="flex items-center justify-between mb-2">
                      <div class="flex items-center gap-3">
                        <div class="w-8 h-8 rounded" style="background-color: ${zone.color}"></div>
                        <div>
                          <h4 class="font-semibold text-gray-900">${zone.name}</h4>
                          <p class="text-xs text-gray-600">${zone.seats.length} seats</p>
                        </div>
                      </div>
                      <button type="button" class="delete-zone-btn" data-zone-index="${index}">
                        <i class="fas fa-trash-alt text-red-600"></i>
                      </button>
                    </div>
                    <button type="button" class="assign-zone-seats-btn" data-zone-index="${index}">
                      Assign Seats
                    </button>
                  </div>
                `;
                    })
                    .join("")
              );
            }
          );
        });

        const attachZoneHandlers = () => {
          $(".delete-zone-btn")
            .off("click")
            .on("click", function () {
              const zoneIndex = parseInt($(this).data("zone-index"));
              const zone = showtime.pricingZones[zoneIndex];

              Swal.fire({
                title: "Delete Zone?",
                text: `Remove "${zone.name}" zone?`,
                icon: "warning",
                showCancelButton: true,
                confirmButtonColor: SwalColors.danger,
                confirmButtonText: "Delete",
              }).then((result) => {
                if (result.isConfirmed) {
                  showtime.pricingZones.splice(zoneIndex, 1);
                  $(this).closest(".zone-item").remove();
                  notify.success("Zone deleted");
                }
              });
            });

          $(".assign-zone-seats-btn")
            .off("click")
            .on(
              "click",
              async function () {
                const zoneIndex = parseInt($(this).data("zone-index"));
                const zone = showtime.pricingZones[zoneIndex];

                const layout = showtime.seatLayout || {
                  rows: 5,
                  seatsPerRow: 8,
                };
                const seatDetails = showtime.seatDetails || {};

                const assignResult = await Swal.fire({
                  title: `Assign Seats to "${zone.name}"`,
                  html: `
                <div class="text-left space-y-4 text-gray-900">
                  <div class="bg-indigo-50 border border-indigo-200 rounded-lg p-3">
                    <p class="text-sm">Click seats on the map to add/remove them from this zone</p>
                    <p class="text-xs text-gray-600 mt-1">Currently assigned: <span id="zone-seat-count" class="font-bold">${zone.seats.length}</span> seats</p>
                  </div>

                  <div class="bg-gray-50 rounded-lg p-4 overflow-auto" style="max-height: 400px;">
                    <div id="zone-seat-map" class="flex justify-center"></div>
                  </div>

                  <div class="flex gap-2">
                    <button type="button" id="clear-zone-btn" class="flex-1 px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm">
                      Clear All
                    </button>
                    <button type="button" id="select-all-zone-btn" class="flex-1 px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700 text-sm">
                      Select All
                    </button>
                  </div>
                </div>
              `,
                  width: "700px",
                  showCancelButton: true,
                  confirmButtonText: "Save Selection",
                  didOpen: () => {
                    let selectedSeats = [...zone.seats];

                    const renderZoneMap = () => {
                      const mapHTML = this.generateInteractiveSeatMap(
                        layout.rows,
                        layout.seatsPerRow,
                        seatDetails,
                        selectedSeats
                      );
                      $("#zone-seat-map").html(mapHTML);
                      $("#zone-seat-count").text(selectedSeats.length);

                      $(".interactive-seat").on("click", function () {
                        const seatId = $(this).data("seat-id");
                        const index = selectedSeats.indexOf(seatId);

                        if (index > -1) {
                          selectedSeats.splice(index, 1);
                        } else {
                          selectedSeats.push(seatId);
                        }

                        renderZoneMap();
                      });
                    };

                    renderZoneMap();

                    $("#clear-zone-btn").on("click", () => {
                      selectedSeats = [];
                      renderZoneMap();
                    });

                    $("#select-all-zone-btn").on("click", () => {
                      selectedSeats = [];
                      for (let row = 0; row < layout.rows; row++) {
                        for (let seat = 0; seat < layout.seatsPerRow; seat++) {
                          const rowLetter = String.fromCharCode(65 + row);
                          const seatNumber = seat + 1;
                          selectedSeats.push(`${rowLetter}${seatNumber}`);
                        }
                      }
                      renderZoneMap();
                    });
                  },
                  preConfirm: () => {
                    const uniqueSeats = new Set();
                    $("#zone-seat-map")
                      .find(".interactive-seat")
                      .each(function () {
                        const seatId = $(this).data("seat-id");
                        if (
                          zone.seats.includes(seatId) ||
                          $(this).find("rect").attr("stroke") === "#ca8a04"
                        ) {
                          uniqueSeats.add(seatId);
                        }
                      });
                    return [...uniqueSeats];
                  },
                });

                if (assignResult.isConfirmed) {
                  const seatCount = $("#zone-seat-count").text();
                  zone.seats = Array.from(
                    new Set([...zone.seats, ...assignResult.value])
                  );
                  $(this)
                    .closest(".zone-item")
                    .find(".text-xs")
                    .text(`${zone.seats.length} seats`);
                  notify.success(
                    `${zone.seats.length} seats assigned to "${zone.name}"`
                  );

                  $(`#seatPlan_${showtimeIndex}`).html(
                    this.renderSeatPlanSVG(showtime, showtimeIndex)
                  );
                }
              }.bind(this)
            );
        };

        attachZoneHandlers();
      },
    });

    if (result.isConfirmed) {
      notify.success(`${showtime.pricingZones.length} pricing zones saved`);
      $(`#seatPlan_${showtimeIndex}`).html(
        this.renderSeatPlanSVG(showtime, showtimeIndex)
      );
    }
  },

  cleanup() {
    if (this.performanceFilter) {
      this.performanceFilter.destroy();
      this.performanceFilter = null;
    }
  },
};
