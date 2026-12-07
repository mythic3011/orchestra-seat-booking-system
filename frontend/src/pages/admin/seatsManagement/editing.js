import dayjs from "dayjs";
import $ from "jquery";
import Swal from "sweetalert2";
import { createModal, openModal, closeModal } from "@components/Modal.js";
import { batchUpdateSeatStatus, performanceService } from "@services/performanceService.js";
import { buildSeatDetails, buildSeatStatusMap } from "@utils/seatStatusCalculator.js";
import { getSectionColor } from "@utils/colors.js";
import { seatUtils } from "@utils/booking/seatUtils.js";
import { initializeSeatDetails } from "@utils/booking/seatUtils.js";
import { initSeatMapPanzoom } from "@utils/panzoomSeatMap.js";
import { reportingUtils } from "@utils/reports/reporting.js";
import { keyboard } from "@utils/ui/keyboard.js";
import { notify } from "@utils/ui/notification.js";
import { SeatMapTooltip } from "@utils/ui/seatMapTooltip.js";

const seatEditors = new WeakMap();
const pendingBatches = new WeakSet();

export const seatEditingMethods = {
  updateStats() {
    const performance = this.selectedPerformance;
    const venue = performance?.venue;
    const venueLayout = venue?.layout;
    const seatMap = performance?.seatMap;
    const statusMap = this.seatStatusMap || new Map();

    let totalSeats = 0;
    const sectionStats = {};

    if (venueLayout?.sections && venueLayout.sections.length > 0) {
      venueLayout.sections.forEach((section, index) => {
        const skipIndices = section.seatNumbering?.skipSeatIndices || [];
        const seatsPerRow = section.seatsPerRow - skipIndices.length;
        const sectionSeats = section.rows * seatsPerRow;
        totalSeats += sectionSeats;

        const sectionName = section.name || `Section ${index + 1}`;
        sectionStats[sectionName.toLowerCase()] = {
          name: sectionName,
          total: sectionSeats,
          count: sectionSeats,
          index: index,
        };
      });
    } else {
      const layout = this.selectedShowtime.seatLayout || { rows: 5, seatsPerRow: 8 };
      totalSeats = layout.rows * layout.seatsPerRow;
    }

    let availableCount = totalSeats;
    let blockedCount = 0;
    let bookedCount = 0;
    let reservedCount = 0;

    if (seatMap?.indexMap) {
      Object.values(seatMap.indexMap).forEach((seatData) => {
        const sectionName = (seatData.sectionName || seatData.section || "").toLowerCase();
        if (sectionStats[sectionName]) {
          sectionStats[sectionName].count = sectionStats[sectionName].total;
        }
      });
    }

    statusMap.forEach((seatStatus) => {
      if (seatStatus.status === "booked") {
        bookedCount++;
        availableCount--;
      } else if (seatStatus.status === "reserved") {
        reservedCount++;
        availableCount--;
      }
    });

    const showtimeSeatDetails = this.selectedShowtime?.seatDetails || {};
    Object.values(showtimeSeatDetails).forEach((detail) => {
      if (detail.status === "blocked") {
        blockedCount++;
        if (!statusMap.has(detail.seatId)) {
          availableCount--;
        }
      }
    });

    $("#totalSeats").text(totalSeats);
    $("#availableSeats").text(availableCount);
    $("#blockedSeats").text(blockedCount);

    let dynamicStatsHTML = "";

    if (bookedCount > 0 || reservedCount > 0) {
      dynamicStatsHTML += `
        <div class="flex justify-between text-sm">
          <span class="text-gray-600">Booked:</span>
          <span class="font-bold text-blue-600">${bookedCount}</span>
        </div>
      `;
      if (reservedCount > 0) {
        dynamicStatsHTML += `
          <div class="flex justify-between text-sm">
            <span class="text-gray-600">Reserved:</span>
            <span class="font-bold text-amber-600">${reservedCount}</span>
          </div>
        `;
      }

      const occupancyPercentage = totalSeats > 0
        ? Math.round(((bookedCount + reservedCount) / totalSeats) * 100)
        : 0;
      dynamicStatsHTML += `
        <div class="flex justify-between text-sm border-t border-gray-200 pt-2 mt-2">
          <span class="text-gray-600">Occupancy:</span>
          <span class="font-bold ${occupancyPercentage > 80 ? "text-red-600" : occupancyPercentage > 50 ? "text-amber-600" : "text-green-600"}">${occupancyPercentage}%</span>
        </div>
      `;
    }

    dynamicStatsHTML += Object.values(sectionStats)
      .sort((a, b) => a.index - b.index)
      .map((stat) => {
        return `
        <div class="flex justify-between text-sm">
          <span class="text-gray-600">${stat.name}:</span>
          <span class="font-bold" style="color: ${this.getSectionColor(stat.index)}">${stat.count}</span>
        </div>
      `;
      })
      .join("");

    $("#dynamicStats").html(dynamicStatsHTML);
  },

  async editSeats() {
    const performance = this.selectedPerformance;
    const showtime = this.selectedShowtime;
    const showtimes = performance?.showtimes;
    const showtimeIndex = showtimes?.indexOf(showtime);
    if (showtimeIndex === undefined || showtimeIndex < 0) {return;}

    const previous = seatEditors.get(this);
    if (previous?.saving) {return;}
    previous?.dispose();

    const layout = showtime.seatLayout || { rows: 5, seatsPerRow: 8 };
    const seatMap = performance.seatMap;
    const venueLayout = performance.venue?.layout;
    const indexMap = venueLayout?.sections?.length ? seatMap?.indexMap : null;
    const sourceDetails = showtime.seatDetails;
    const draft = sourceDetails ? { ...sourceDetails } :
      indexMap ? {} : this.initializeSeatDetails(layout.rows, layout.seatsPerRow);
    const seatIds = indexMap || draft;
    const selectedSeats = new Set();
    const seatTypes = this.getSeatTypes();
    const modalId = "editSeatsModal";

    const modalHTML = createModal({
      id: modalId,
      title: "Edit Seats",
      subtitle: "Click seats to select and apply changes",
      size: "xl",
      body: `
        <div class="space-y-4">
          <div class="bg-blue-50 p-3 rounded-lg">
            <p class="text-sm text-blue-800">Click seats to select. Selected: <span id="modal-selected-count" class="font-bold">0</span></p>
            <div class="flex gap-2 mt-2">
              <button type="button" id="select-all" class="px-3 py-1 bg-blue-500 text-white rounded text-xs hover:bg-blue-600">Select All</button>
              <button type="button" id="clear-all" class="px-3 py-1 bg-gray-400 text-white rounded text-xs hover:bg-gray-500">Clear</button>
            </div>
          </div>

          <div id="interactive-map" class="overflow-auto bg-gray-50 rounded-lg p-4" style="max-height: 500px; min-height: 300px;"></div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">Seat Type</label>
              <select id="status-select" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
                <option value="">- No Change -</option>
                ${seatTypes.map((type) => `
                  <option value="${type.value}" data-section-index="${type.sectionIndex ?? ""}">${type.label}</option>
                `).join("")}
              </select>
            </div>
            <div class="flex items-end">
              <button type="button" id="apply-btn" class="w-full px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors">
                <i class="fas fa-check mr-2"></i>Apply to Selected
              </button>
            </div>
          </div>
        </div>
      `,
      footer: `
        <button type="button" class="modal-close px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors" data-modal="${modalId}">
          Cancel
        </button>
        <button type="button" id="save-seats-btn" class="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors">
          <i class="fas fa-save mr-2"></i>Save Changes
        </button>
      `,
    });

    const $modal = $(modalHTML).appendTo("body");
    const modal = $modal[0];
    const map = modal.querySelector("#interactive-map");
    const count = modal.querySelector("#modal-selected-count");
    const select = modal.querySelector("#status-select");
    const save = modal.querySelector("#save-seats-btn");
    let panzoom = null;
    let tooltip = null;
    let closed = false;
    const editor = { saving: false, dispose: null, save };
    const isCurrent = () => seatEditors.get(this) === editor &&
      this.selectedPerformance === performance && this.selectedShowtime === showtime &&
      performance.showtimes === showtimes && showtimes[showtimeIndex] === showtime &&
      showtime.seatDetails === sourceDetails;
    const canEdit = () => isCurrent() && !closed && modal.isConnected && !editor.saving;
    const releaseMap = () => {
      panzoom?.dispose();
      panzoom = null;
      tooltip?.destroy();
      tooltip = null;
    };
    const stopEditing = () => {
      closed = true;
      releaseMap();
    };
    editor.dispose = () => {
      stopEditing();
      if (seatEditors.get(this) === editor) {seatEditors.delete(this);}
      $modal.stop(true, false).remove();
    };
    seatEditors.set(this, editor);

    const renderMap = () => {
      if (!canEdit()) {return;}
      panzoom?.dispose();
      panzoom = null;
      map.innerHTML = this.generateInteractiveSeatMap(layout.rows, layout.seatsPerRow, draft, [...selectedSeats]);
      count.textContent = selectedSeats.size;

      const statusMap = this.seatStatusMap || new Map();
      const tooltipDetails = buildSeatDetails(seatMap, statusMap, performance.pricingSections || []);
      tooltip ||= new SeatMapTooltip("seat-tooltip-edit");
      tooltip.attach(map, statusMap, tooltipDetails);
      panzoom = initSeatMapPanzoom(map);
    };

    $modal
      .on("modal:beforeClose.modal", stopEditing)
      .on("modal:closed.modal", () => {
        if (!editor.saving) {editor.dispose();}
        else {$modal.remove();}
      })
      .on("click.seatEditor", "#interactive-map .interactive-seat", function (event) {
        if (!canEdit()) {return;}
        event.stopPropagation();
        const id = indexMap ? this.dataset.fullId : this.dataset.seatId || this.dataset.fullId;
        if (!id || !Object.hasOwn(seatIds, id)) {return;}
        if (!selectedSeats.delete(id)) {selectedSeats.add(id);}
        renderMap();
      })
      .on("click.seatEditor", "#select-all", () => {
        if (!canEdit()) {return;}
        const statusMap = this.seatStatusMap || new Map();
        selectedSeats.clear();
        for (const id of Object.keys(seatIds)) {
          const status = statusMap.get(id)?.status;
          if (status !== "booked" && status !== "reserved") {selectedSeats.add(id);}
        }
        renderMap();
      })
      .on("click.seatEditor", "#clear-all", () => {
        if (!canEdit()) {return;}
        selectedSeats.clear();
        renderMap();
      })
      .on("click.seatEditor", "#apply-btn", () => {
        if (!canEdit()) {return;}
        if (!select.value) {
          notify.warning("Please select a seat type");
          return;
        }
        if (!selectedSeats.size) {
          notify.warning("Please select at least one seat");
          return;
        }
        const sectionIndex = select.selectedOptions[0].dataset.sectionIndex;
        for (const id of selectedSeats) {
          const detail = { ...draft[id] };
          if (sectionIndex !== "") {
            detail.status = "assigned";
            detail.sectionIndex = Number(sectionIndex);
          } else {
            detail.status = select.value;
            delete detail.sectionIndex;
          }
          draft[id] = detail;
        }
        selectedSeats.clear();
        select.value = "";
        renderMap();
      })
      .on("click.seatEditor", "#save-seats-btn", async () => {
        if (!canEdit() || pendingBatches.has(this)) {return;}
        editor.saving = true;
        save.disabled = true;
        const updatedShowtimes = showtimes.slice();
        updatedShowtimes[showtimeIndex] = { ...showtime, seatDetails: draft };
        try {
          try {
            await performanceService.update(performance.id, { showtimes: updatedShowtimes });
          } catch {
            if (isCurrent() && !closed) {notify.error("Failed to save seat layout");}
            return;
          }
          if (!isCurrent()) {return;}
          showtime.seatDetails = draft;
          if (!closed) {closeModal(modalId);}
          this.renderSeatMap();
          this.updateStats();
          notify.success("Seat changes saved successfully!");
        } finally {
          editor.saving = false;
          save.disabled = false;
          if (closed && !modal.isConnected) {editor.dispose();}
        }
      });

    openModal(modalId, { onOpen: renderMap });
  },

  saveSeatEditorDraft() {
    seatEditors.get(this)?.save.click();
  },

  async batchOperations() {
    const performance = this.selectedPerformance;
    const showtime = this.selectedShowtime;
    const showtimeId = showtime?.id ?? showtime?.showtimeId ?? "";
    const indexMap = performance?.seatMap?.indexMap;
    if (!performance?.id || showtimeId === "" || !indexMap) {
      notify.warning("Select a showtime with a seat map");
      return;
    }
    const root = document.getElementById("seatMapContainer");
    const isCurrent = () => root?.isConnected && document.getElementById("seatMapContainer") === root &&
      this.selectedPerformance === performance && this.selectedShowtime === showtime;
    const apply = async (status, matches, popup) => {
      if (!isCurrent() || pendingBatches.has(this) || seatEditors.get(this)?.saving) {return;}
      const statusMap = this.seatStatusMap;
      const blocked = new Set(performance.seatMap.blockedSeats?.[String(showtimeId)] || []);
      const ids = [];
      for (const [id, seat] of Object.entries(indexMap)) {
        const currentStatus = statusMap?.get(id)?.status;
        if (seat.unavailable || currentStatus === "booked" || currentStatus === "reserved" ||
            !matches(seat)) {continue;}
        if (status === "available" ? blocked.has(id) : !blocked.has(id) && currentStatus !== "blocked") {
          ids.push(id);
        }
      }
      if (!ids.length) {
        notify.info("No matching seats need an update");
        return;
      }
      pendingBatches.add(this);
      try {
        try {
          await batchUpdateSeatStatus(performance.id, String(showtimeId), ids, status);
        } catch {
          if (isCurrent()) {notify.error("Failed to update seats");}
          return;
        }
        if (!isCurrent()) {return;}
        if (Swal.getPopup() === popup) {Swal.close();}
        try {
          const refreshed = await performanceService.getById(performance.id);
          if (!isCurrent()) {return;}
          if (!refreshed?.seatMap?.indexMap) {throw new Error("Seat map unavailable");}
          performance.seatMap = refreshed.seatMap;
          this.seatStatusMap = buildSeatStatusMap(this.bookingsData, refreshed.seatMap, showtimeId);
          this.renderSeatMap();
          this.updateStats();
        } catch {
          if (isCurrent()) {notify.warning("Seats were updated. Reload to see their current status.");}
          return;
        }
        notify.success(status === "blocked" ? "Seats blocked" : "Seat blocks removed");
      } finally {
        pendingBatches.delete(this);
      }
    };
    await Swal.fire({
      title:
        "<i class=\"fas fa-layer-group text-purple-600 mr-2\"></i>Batch Operations",
      html: `
        <div class="text-left p-4 space-y-4">
          <button type="button" id="block-all" class="w-full px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600">
            <i class="fas fa-ban mr-2"></i>Block All Seats
          </button>
          <button type="button" id="available-all" class="w-full px-4 py-2 bg-green-500 text-white rounded hover:bg-green-600">
            <i class="fas fa-check mr-2"></i>Make All Available
          </button>
          <button type="button" id="block-row" class="w-full px-4 py-2 bg-orange-500 text-white rounded hover:bg-orange-600">
            <i class="fas fa-minus mr-2"></i>Block Entire Row
          </button>
          <button type="button" id="block-column" class="w-full px-4 py-2 bg-yellow-500 text-white rounded hover:bg-yellow-600">
            <i class="fas fa-grip-lines-vertical mr-2"></i>Block Entire Column
          </button>
        </div>
      `,
      showCancelButton: true,
      showConfirmButton: false,
      cancelButtonText: "Close",
      didOpen: (popup) => {
        popup.querySelector("#block-all").addEventListener("click", async () => {
          const confirm = await Swal.fire({
            title: "Block All Seats?",
            text: "This will block unbooked seats in this showtime",
            icon: "warning",
            showCancelButton: true,
            confirmButtonText: "Yes, block all",
          });
          if (confirm.isConfirmed) {await apply("blocked", () => true, popup);}
        });
        popup.querySelector("#available-all").addEventListener("click", () =>
          apply("available", () => true, popup));
        popup.querySelector("#block-row").addEventListener("click", async () => {
          const { value } = await Swal.fire({
            title: "Enter Row Letter",
            input: "text",
            inputPlaceholder: "e.g., A, B, C",
            showCancelButton: true,
          });
          const row = value?.trim().toUpperCase();
          if (row) {await apply("blocked", seat => seat.rowLabel?.toUpperCase() === row, popup);}
        });
        popup.querySelector("#block-column").addEventListener("click", async () => {
          const { value } = await Swal.fire({
            title: "Enter Seat Number",
            input: "number",
            inputPlaceholder: "e.g., 1, 2, 3",
            showCancelButton: true,
          });
          const number = Number(value);
          if (Number.isSafeInteger(number) && number > 0) {
            await apply("blocked", seat => seat.seatNumber === number, popup);
          }
        });
      },
    });
  },

  exportSeatMap() {
    const showtime = this.selectedShowtime;
    const performance = this.selectedPerformance;
    const venue = performance?.venue;
    const venueLayout = venue?.layout;
    const seatMap = performance?.seatMap;
    const pricingSections = performance?.pricingSections || [];

    const data = {
      performance: performance.title,
      composer: performance.composer,
      showtime: dayjs(showtime.dateTime).format("YYYY-MM-DD HH:mm"),
      venue: {
        id: venue?.id,
        name: showtime.venueName || venue?.name,
        layout: venueLayout,
      },
      seatMap: {
        indexMap: seatMap?.indexMap || {},
      },
      pricingSections: pricingSections,
      seatDetails: showtime.seatDetails || {},
      exportedAt: dayjs().format("YYYY-MM-DD HH:mm:ss"),
      version: "2.0",
    };

    const dataStr = JSON.stringify(data, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `seat-map-${performance.title.replace(
      /\s+/g,
      "-"
    )}-${dayjs().format("YYYY-MM-DD")}.json`;
    link.click();
    URL.revokeObjectURL(url);

    notify.success("Seat map exported successfully!");
  },

  async advancedSelection() {
    const showtime = this.selectedShowtime;
    const performance = this.selectedPerformance;
    const seatMap = performance?.seatMap;
    const venue = performance?.venue;
    const venueLayout = venue?.layout;

    let seatDetails = {};
    let rowLetters = [];

    if (venueLayout?.sections && venueLayout.sections.length > 0 && seatMap?.indexMap) {
      const pricingSections = performance?.pricingSections || [];
      const statusMap = this.seatStatusMap || new Map();
      seatDetails = buildSeatDetails(seatMap, statusMap, pricingSections);

      if (showtime.seatDetails) {
        Object.entries(showtime.seatDetails).forEach(([seatId, detail]) => {
          if (seatDetails[seatId]) {
            seatDetails[seatId].status = detail.status || seatDetails[seatId].status;
            if (detail.sectionIndex !== undefined) {
              seatDetails[seatId].sectionIndex = detail.sectionIndex;
            }
          }
        });
      }

      const uniqueRows = new Set();
      Object.values(seatMap.indexMap).forEach((seat) => {
        if (seat.rowLabel) {
          uniqueRows.add(seat.rowLabel.toUpperCase());
        }
      });
      rowLetters = Array.from(uniqueRows).sort();
    } else {
      const layout = showtime.seatLayout || { rows: 5, seatsPerRow: 8 };
      seatDetails = showtime.seatDetails || {};
      const rows = layout.rows || 8;
      for (let i = 0; i < rows; i++) {
        rowLetters.push(String.fromCharCode(65 + i));
      }
    }

    const result = await Swal.fire({
      title:
        "<i class=\"fas fa-mouse-pointer text-blue-600 mr-2\"></i>Advanced Selection Tools",
      html: `
        <div class="text-left space-y-4">
          <div class="bg-blue-50 border border-blue-200 rounded-lg p-3">
            <p class="text-sm text-blue-800">
              <i class="fas fa-info-circle mr-1"></i>
              Use these tools to quickly select multiple seats based on patterns, rows, or ranges.
            </p>
          </div>

          <div>
            <h4 class="font-semibold text-gray-900 mb-3">
              <i class="fas fa-th-list mr-2"></i>Row Selection
            </h4>
            <div class="grid grid-cols-6 gap-2 mb-3">
              ${rowLetters
          .map(
            (letter) => `
                <button type="button" class="row-select-btn px-2 py-1 bg-gray-200 hover:bg-indigo-500 hover:text-white rounded text-sm transition-colors" data-row="${letter}">
                  Row ${letter}
                </button>
              `
          )
          .join("")}
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-xs text-gray-700 mb-1">From Row</label>
                <select id="rowRangeStart" class="w-full px-2 py-1 border border-gray-300 rounded text-sm">
                  ${rowLetters
          .map(
            (letter) => `<option value="${letter}">${letter}</option>`
          )
          .join("")}
                </select>
              </div>
              <div>
                <label class="block text-xs text-gray-700 mb-1">To Row</label>
                <select id="rowRangeEnd" class="w-full px-2 py-1 border border-gray-300 rounded text-sm">
                  ${rowLetters
          .map(
            (letter) => `<option value="${letter}">${letter}</option>`
          )
          .join("")}
                </select>
              </div>
            </div>
            <button type="button" id="selectRowRange" class="w-full mt-2 px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700 text-sm">
              <i class="fas fa-arrows-alt-v mr-1"></i>Select Row Range
            </button>
          </div>

          <div>
            <h4 class="font-semibold text-gray-900 mb-3">
              <i class="fas fa-magic mr-2"></i>Pattern Selection
            </h4>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" class="pattern-btn px-3 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded text-sm" data-pattern="alternating">
                <i class="fas fa-chess-board mr-1"></i>Alternating
              </button>
              <button type="button" class="pattern-btn px-3 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded text-sm" data-pattern="checkerboard">
                <i class="fas fa-th mr-1"></i>Checkerboard
              </button>
              <button type="button" class="pattern-btn px-3 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded text-sm" data-pattern="front">
                <i class="fas fa-arrow-up mr-1"></i>Front Rows
              </button>
              <button type="button" class="pattern-btn px-3 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded text-sm" data-pattern="back">
                <i class="fas fa-arrow-down mr-1"></i>Back Rows
              </button>
              <button type="button" class="pattern-btn px-3 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded text-sm" data-pattern="center">
                <i class="fas fa-compress-alt mr-1"></i>Center
              </button>
              <button type="button" class="pattern-btn px-3 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded text-sm" data-pattern="sides">
                <i class="fas fa-expand-alt mr-1"></i>Sides
              </button>
              <button type="button" class="pattern-btn px-3 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded text-sm" data-pattern="aisle">
                <i class="fas fa-arrows-alt-h mr-1"></i>Aisle Seats
              </button>
            </div>
          </div>

          <div>
            <h4 class="font-semibold text-gray-900 mb-3">
              <i class="fas fa-filter mr-2"></i>Status Selection
            </h4>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" class="status-select-btn px-3 py-2 bg-green-500 hover:bg-green-600 text-white rounded text-sm" data-status="available">
                <i class="fas fa-check mr-1"></i>Available
              </button>
              <button type="button" class="status-select-btn px-3 py-2 bg-red-500 hover:bg-red-600 text-white rounded text-sm" data-status="blocked">
                <i class="fas fa-ban mr-1"></i>Blocked
              </button>
              <button type="button" class="status-select-btn px-3 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded text-sm" data-status="reserved">
                <i class="fas fa-lock mr-1"></i>Reserved
              </button>
              <button type="button" class="status-select-btn px-3 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded text-sm" data-status="vip">
                <i class="fas fa-star mr-1"></i>VIP
              </button>
            </div>
          </div>

          <div class="bg-gray-50 rounded-lg p-3">
            <div class="flex justify-between items-center">
              <span class="text-sm text-gray-700">Selected Seats:</span>
              <span id="advSelectionCount" class="font-bold text-indigo-600 text-lg">0</span>
            </div>
          </div>
        </div>
      `,
      width: "700px",
      showCancelButton: true,
      showConfirmButton: true,
      confirmButtonText: "Apply Selection",
      cancelButtonText: "Close",
      didOpen: () => {
        let selectedSeats = [];

        const updateCount = () => {
          $("#advSelectionCount").text(selectedSeats.length);
        };

        $(".row-select-btn").on("click", function () {
          const row = $(this).data("row");
          const rowSeats = seatUtils.selectRow(seatDetails, null, row);
          selectedSeats = [...new Set([...selectedSeats, ...rowSeats])];
          $(this).addClass("bg-indigo-500 text-white");
          updateCount();
        });

        $("#selectRowRange").on("click", function () {
          const startRow = $("#rowRangeStart").val();
          const endRow = $("#rowRangeEnd").val();
          const rangeSeats = seatUtils.selectRowRange(
            seatDetails,
            null,
            startRow,
            endRow
          );
          selectedSeats = [...new Set([...selectedSeats, ...rangeSeats])];
          updateCount();
          notify.success(`Selected rows ${startRow} to ${endRow}`);
        });

        $(".pattern-btn").on("click", function () {
          const pattern = $(this).data("pattern");
          const patternSeats = seatUtils.selectPattern(
            seatDetails,
            null,
            pattern
          );
          selectedSeats = [...new Set([...selectedSeats, ...patternSeats])];
          updateCount();
          notify.success(`Applied ${pattern} pattern`);
        });

        $(".status-select-btn").on("click", function () {
          const status = $(this).data("status");
          const statusSeats = seatUtils.selectByStatus(seatDetails, status);
          selectedSeats = [...new Set([...selectedSeats, ...statusSeats])];
          updateCount();
          notify.success(`Selected all ${status} seats`);
        });
      },
      preConfirm: () => {
        const selectedSeats = [];

        $(".row-select-btn.bg-indigo-500").each(function () {
          const row = $(this).data("row");
          selectedSeats.push(...seatUtils.selectRow(seatDetails, null, row));
        });

        return [...new Set(selectedSeats)];
      },
    });

    if (result.isConfirmed && result.value && result.value.length > 0) {
      notify.success(
        `${result.value.length} seats selected. Use Batch Operations to modify them.`
      );
    }
  },

  async generateReport() {
    const report = reportingUtils.generateDetailedReport(
      this.selectedShowtime,
      this.selectedPerformance
    );

    const htmlReport = reportingUtils.generateHTMLReport(report);

    const result = await Swal.fire({
      title:
        "<i class=\"fas fa-chart-bar text-teal-600 mr-2\"></i>Seat Utilization & Revenue Report",
      html: `
        <div class="text-left space-y-4">
          ${htmlReport}

          <div class="mt-6 pt-4 border-t flex gap-2 justify-end">
            <button id="export-json-btn" class="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors">
              <i class="fas fa-file-code mr-2"></i>Export JSON
            </button>
            <button id="export-csv-btn" class="px-4 py-2 bg-green-500 text-white rounded hover:bg-green-600 transition-colors">
              <i class="fas fa-file-csv mr-2"></i>Export CSV
            </button>
            <button id="print-btn" class="px-4 py-2 bg-purple-500 text-white rounded hover:bg-purple-600 transition-colors">
              <i class="fas fa-print mr-2"></i>Print
            </button>
          </div>
        </div>
      `,
      width: "900px",
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonText: "Close",
      didOpen: () => {
        $("#export-json-btn").on("click", () => {
          const filename = `report-${this.selectedPerformance.title.replace(
            /\s+/g,
            "-"
          )}-${dayjs().format("YYYY-MM-DD")}.json`;
          reportingUtils.exportReportAsJSON(report, filename);
          notify.success("Report exported as JSON");
        });

        $("#export-csv-btn").on("click", () => {
          const filename = `report-${this.selectedPerformance.title.replace(
            /\s+/g,
            "-"
          )}-${dayjs().format("YYYY-MM-DD")}.csv`;
          reportingUtils.exportReportAsCSV(report, filename);
          notify.success("Report exported as CSV");
        });

        $("#print-btn").on("click", () => {
          const printWindow = window.open("", "_blank");
          printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
              <title>Seat Report - ${report.performance}</title>
              <style>
                @media print {
                  button { display: none; }
                  .no-print { display: none; }
                }
              </style>
            </head>
            <body>
              ${htmlReport}
              <script>
                window.print();
                setTimeout(() => window.close(), 100);
              </script>
            </body>
            </html>
          `);
          printWindow.document.close();
        });
      },
    });
  },

  cleanup() {
    seatEditors.get(this)?.dispose();
    $("#performanceSelect").off("change");
    $("#showtimeSelect").off("change");
    $("#editSeatsBtn").off("click");
    $("#advancedSelectionBtn").off("click");
    $("#batchOperationsBtn").off("click");
    $("#generateReportBtn").off("click");
    $("#exportSeatsBtn").off("click");

    if (this.unsubscribeURLChanges) {
      this.unsubscribeURLChanges();
      this.unsubscribeURLChanges = null;
    }

    if (this.urlQueryManager) {
      this.urlQueryManager.destroy();
      this.urlQueryManager = null;
    }

    if (this.panzoomInstance) {
      this.panzoomInstance.dispose();
      this.panzoomInstance = null;
    }

    if (this.mainViewTooltip) {
      this.mainViewTooltip.destroy();
      this.mainViewTooltip = null;
    }

    this.bookingsData = null;
    this.seatStatusMap = null;
    this.bookingsLoading = false;
    this.bookingsLoaded = false;

    keyboard.unbindAll();

  },
};
