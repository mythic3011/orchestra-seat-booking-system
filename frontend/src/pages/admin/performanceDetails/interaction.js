import page from "page";
import { getSeatColor } from "@utils/seatStatusCalculator.js";
import { ROUTES } from "@config/routes.js";
import { escapeHtml } from "@utils/utils.js";

export const interactionMethods = {
  async afterRender(params) {
  },

  attachEventHandlers() {
    const backButton = document.getElementById("back-to-performances");
    const backButtonMobile = document.getElementById("back-to-performances-mobile");

    if (backButton) {
      backButton.addEventListener("click", () => {
        page(ROUTES.ADMIN.PERFORMANCES);
      });
    }

    if (backButtonMobile) {
      backButtonMobile.addEventListener("click", () => {
        page(ROUTES.ADMIN.PERFORMANCES);
      });
    }


    const deleteBtn = document.getElementById("delete-performance-btn");
    if (deleteBtn) {
      deleteBtn.addEventListener("click", () => {
        this.handleDeletePerformance();
      });
    }

    this.attachShowtimeHandlers();
    this.attachEditModeToolbarHandlers();
    this.attachSelectionToolbarHandlers();
    this.attachKeyboardShortcuts();
  },

  attachKeyboardShortcuts() {
    if (this._keyboardHandler) {
      document.removeEventListener("keydown", this._keyboardHandler);
    }

    this._keyboardHandler = (e) => {
      const target = e.target;
      const isInputField = target.tagName === "INPUT" ||
                          target.tagName === "TEXTAREA" ||
                          target.tagName === "SELECT" ||
                          target.isContentEditable;

      if (isInputField) {
        return;
      }

      const userAgent = navigator.userAgent.toLowerCase();
      const isMac = userAgent.includes("mac") || userAgent.includes("macintosh");
      const modifierKey = isMac ? e.metaKey : e.ctrlKey;

      switch (e.key.toLowerCase()) {
        case "escape":
          if (this._editMode && this._selectedSeats.length > 0) {
            e.preventDefault();
            this.clearSeatSelection();
          }
          break;

        case "a":
          if (modifierKey && !e.shiftKey && this._editMode) {
            e.preventDefault();
            this.selectAllAvailableSeats();
          }
          break;

        case "b":
          if (!modifierKey && !e.shiftKey && !e.altKey && this._editMode && this._selectedSeats.length > 0) {
            e.preventDefault();
            this.handleToolbarAction("block");
          }
          break;

        case "u":
          if (!modifierKey && !e.shiftKey && !e.altKey && this._editMode && this._selectedSeats.length > 0) {
            e.preventDefault();
            this.handleToolbarAction("unblock");
          }
          break;

        case "z":
          if (modifierKey && e.shiftKey && this._editMode) {
            e.preventDefault();
            this.handleRedo();
          } else if (modifierKey && !e.shiftKey && this._editMode) {
            e.preventDefault();
            this.handleUndo();
          }
          break;

        default:
          break;
      }
    };

    document.addEventListener("keydown", this._keyboardHandler);

    this.announceToScreenReader("Keyboard shortcuts enabled.");
  },

  async handleUndo() {
    if (this._undoStack.length === 0) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 2000,
          position: { x: "right", y: "top" },
        });
        notyf.error("Nothing to undo");
      }
      this.announceToScreenReader("Nothing to undo");
      return;
    }

    const change = this._undoStack.pop();

    try {
      await this.updateSeatStatus(change.seatIds, change.previousStatus, false);

      this._redoStack.push(change);

      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 2000,
          position: { x: "right", y: "top" },
        });
        notyf.success(`Undone: ${change.seatIds.length} seat(s) reverted to ${change.previousStatus}`);
      }

      this.announceToScreenReader(`Undone: ${change.seatIds.length} seats reverted to ${change.previousStatus}`);
    } catch (error) {
      console.error("Undo failed:", error);

      this._undoStack.push(change);

      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        notyf.error("Failed to undo: " + error.message);
      }

      this.announceToScreenReader("Failed to undo: " + error.message);
    }
  },

  async handleRedo() {
    if (this._redoStack.length === 0) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 2000,
          position: { x: "right", y: "top" },
        });
        notyf.error("Nothing to redo");
      }
      this.announceToScreenReader("Nothing to redo");
      return;
    }

    const change = this._redoStack.pop();

    try {
      await this.updateSeatStatus(change.seatIds, change.newStatus, false);

      this._undoStack.push(change);

      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 2000,
          position: { x: "right", y: "top" },
        });
        notyf.success(`Redone: ${change.seatIds.length} seat(s) changed to ${change.newStatus}`);
      }

      this.announceToScreenReader(`Redone: ${change.seatIds.length} seats changed to ${change.newStatus}`);
    } catch (error) {
      console.error("Redo failed:", error);

      this._redoStack.push(change);

      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        notyf.error("Failed to redo: " + error.message);
      }

      this.announceToScreenReader("Failed to redo: " + error.message);
    }
  },

  pushToUndoStack(seatIds, previousStatus, newStatus) {
    const change = {
      action: newStatus === "blocked" ? "block" : "unblock",
      seatIds: [...seatIds],
      previousStatus: previousStatus,
      newStatus: newStatus,
      timestamp: Date.now(),
    };

    this._undoStack.push(change);

    if (this._undoStack.length > 10) {
      this._undoStack.shift();
    }

    this._redoStack = [];
  },

  getModifierKeyLabel() {
    const userAgent = navigator.userAgent.toLowerCase();
    const isMac = userAgent.includes("mac") || userAgent.includes("macintosh");
    return isMac ? "⌘" : "Ctrl";
  },



  attachEditModeToolbarHandlers() {
    $("#select-all-seats").on("click", () => {
      this.selectAllAvailableSeats();
    });

    $("#select-all-blocked").on("click", () => {
      this.selectAllBlockedSeats();
    });

    $("#clear-selection").on("click", () => {
      this.clearSeatSelection();
    });

    const batchOperationsBtn = document.getElementById("batch-operations-btn");
    const batchOperationsMenu = document.getElementById("batch-operations-menu");

    if (batchOperationsBtn && batchOperationsMenu) {
      batchOperationsBtn.addEventListener("click", () => {
        batchOperationsMenu.classList.toggle("hidden");
      });

      document.addEventListener("click", (e) => {
        if (!batchOperationsBtn.contains(e.target) && !batchOperationsMenu.contains(e.target)) {
          batchOperationsMenu.classList.add("hidden");
        }
      });
    }

    const batchOpItems = document.querySelectorAll(".batch-op-item");
    batchOpItems.forEach(item => {
      item.addEventListener("click", () => {
        const action = item.getAttribute("data-action");
        this.handleBatchOperation(action);
        if (batchOperationsMenu) {
          batchOperationsMenu.classList.add("hidden");
        }
      });
    });

    const filterSeatsBtn = document.getElementById("filter-seats-btn");
    const filterSeatsMenu = document.getElementById("filter-seats-menu");

    if (filterSeatsBtn && filterSeatsMenu) {
      filterSeatsBtn.addEventListener("click", () => {
        filterSeatsMenu.classList.toggle("hidden");
      });

      document.addEventListener("click", (e) => {
        if (!filterSeatsBtn.contains(e.target) && !filterSeatsMenu.contains(e.target)) {
          filterSeatsMenu.classList.add("hidden");
        }
      });
    }

    const filterItems = document.querySelectorAll(".filter-item");
    filterItems.forEach(item => {
      item.addEventListener("click", () => {
        const filter = item.getAttribute("data-filter");
        this.applySeatFilter(filter);
        if (filterSeatsMenu) {
          filterSeatsMenu.classList.add("hidden");
        }
      });
    });
  },

  attachSelectionToolbarHandlers() {
    const toolbarBlockBtn = document.getElementById("toolbar-block-btn");
    if (toolbarBlockBtn) {
      toolbarBlockBtn.addEventListener("click", () => {
        this.handleToolbarAction("block");
      });
    }

    const toolbarUnblockBtn = document.getElementById("toolbar-unblock-btn");
    if (toolbarUnblockBtn) {
      toolbarUnblockBtn.addEventListener("click", () => {
        this.handleToolbarAction("unblock");
      });
    }

    const toolbarClearBtn = document.getElementById("toolbar-clear-btn");
    if (toolbarClearBtn) {
      toolbarClearBtn.addEventListener("click", () => {
        this.handleToolbarAction("clear");
      });
    }
  },

  selectAllAvailableSeats() {
    if (!this._seatStatusMap) {
      return;
    }

    this.clearSeatSelection();

    const container = $(".seat-map-container");
    if (!container.length) {
      return;
    }

    const seatElements = container.find(".seat, .interactive-seat");
    let selectedCount = 0;

    seatElements.each((index, seatElement) => {
      const $seat = $(seatElement);
      const fullId = $seat.attr("data-full-id");

      if (!fullId) {
        return;
      }

      const seatStatus = this._seatStatusMap.get(fullId);
      const status = seatStatus?.status || $seat.attr("data-status") || "available";

      if (status === "available") {
        this._selectedSeats.push(fullId);
        this.addSeatHighlight(seatElement);
        selectedCount++;
      }
    });

    this.announceToScreenReader(`All available seats selected. ${selectedCount} seats selected.`);

    const Notyf = window.Notyf;
    if (Notyf) {
      const notyf = new Notyf({
        duration: 2000,
        position: { x: "right", y: "top" },
      });
      notyf.success(`${selectedCount} available seats selected`);
    }

    this.refreshSelectionToolbar();
  },

  selectAllBlockedSeats() {
    if (!this._seatStatusMap) {
      return;
    }

    this.clearSeatSelection();

    const container = $(".seat-map-container");
    if (!container.length) {
      return;
    }

    const seatElements = container.find(".seat, .interactive-seat");
    let selectedCount = 0;

    seatElements.each((index, seatElement) => {
      const $seat = $(seatElement);
      const fullId = $seat.attr("data-full-id");

      if (!fullId) {
        return;
      }

      const seatStatus = this._seatStatusMap.get(fullId);
      const status = seatStatus?.status || $seat.attr("data-status");

      if (status === "blocked") {
        this._selectedSeats.push(fullId);
        this.addSeatHighlight(seatElement);
        selectedCount++;
      }
    });

    if (selectedCount === 0) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 2000,
          position: { x: "right", y: "top" },
        });
        notyf.error("No blocked seats found");
      }
      return;
    }

    this.announceToScreenReader(`All blocked seats selected. ${selectedCount} seats selected.`);

    const Notyf = window.Notyf;
    if (Notyf) {
      const notyf = new Notyf({
        duration: 2000,
        position: { x: "right", y: "top" },
      });
      notyf.success(`${selectedCount} blocked seats selected`);
    }

    this.refreshSelectionToolbar();
  },

  clearSeatSelection() {
    if (this._selectedSeats.length === 0) {
      return;
    }

    const container = document.querySelector(".seat-map-container");
    if (container) {
      this._selectedSeats.forEach(fullId => {
        const seatElement = container.querySelector(`[data-full-id="${fullId}"]`);
        if (seatElement) {
          this.removeSeatHighlight(seatElement);
        }
      });
    }

    const count = this._selectedSeats.length;
    this._selectedSeats = [];

    this.announceToScreenReader(`Selection cleared. ${count} seats deselected.`);

    const Notyf = window.Notyf;
    if (Notyf) {
      const notyf = new Notyf({
        duration: 2000,
        position: { x: "right", y: "top" },
      });
      notyf.success(`Selection cleared (${count} seats)`);
    }

    this.refreshSelectionToolbar();
  },

  async handleBatchOperation(action) {
    if (!this._selectedShowtimeId) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        notyf.error("Please select a showtime first");
      }
      return;
    }

    switch (action) {
      case "block-row":
        await this.showBlockRowDialog();
        break;

      case "block-section":
        await this.showBlockSectionDialog();
        break;

      case "select-by-status":
        await this.showSelectByStatusDialog();
        break;

      default:
        console.warn(`Unknown batch operation: ${action}`);
    }
  },

  async showBlockRowDialog() {
    const Swal = (await import("sweetalert2")).default;

    const rowOptions = this.generateRowOptions();

    if (rowOptions.length === 0) {
      await Swal.fire({
        title: "No Rows Available",
        text: "No rows found in the current seat map.",
        icon: "info",
        confirmButtonText: "OK",
        confirmButtonColor: "#4f46e5",
        customClass: {
          popup: "rounded-xl shadow-2xl",
          confirmButton: "rounded-lg px-6 py-3 font-semibold"
        }
      });
      return;
    }

    const result = await Swal.fire({
      title: "Block Row",
      html: `
        <div class="text-left space-y-4">
          <div>
            <label class="block text-sm font-semibold text-gray-700 mb-2">Select Row</label>
            <select id="row-selector" class="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
              ${rowOptions.map(opt => `<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</option>`).join("")}
            </select>
          </div>
          <div class="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
            <p class="text-sm text-yellow-800">
              <i class="fas fa-exclamation-triangle mr-2"></i>
              This will block all available seats in the selected row.
            </p>
          </div>
        </div>
      `,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Block Row",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#6b7280",
      customClass: {
        popup: "rounded-xl shadow-2xl",
        confirmButton: "rounded-lg px-6 py-3 font-semibold",
        cancelButton: "rounded-lg px-6 py-3 font-semibold"
      },
      preConfirm: () => {
        const selector = document.getElementById("row-selector");
        return selector ? selector.value : null;
      }
    });

    if (result.isConfirmed && result.value) {
      await this.executeBatchBlockRow(result.value);
    }
  },

  async showBlockSectionDialog() {
    const Swal = (await import("sweetalert2")).default;

    const sectionOptions = this.generateSectionOptions();

    if (sectionOptions.length === 0) {
      await Swal.fire({
        title: "No Sections Available",
        text: "This venue does not have multiple sections.",
        icon: "info",
        confirmButtonText: "OK",
        confirmButtonColor: "#4f46e5",
        customClass: {
          popup: "rounded-xl shadow-2xl",
          confirmButton: "rounded-lg px-6 py-3 font-semibold"
        }
      });
      return;
    }

    const result = await Swal.fire({
      title: "Block Section",
      html: `
        <div class="text-left space-y-4">
          <div>
            <label class="block text-sm font-semibold text-gray-700 mb-2">Select Section</label>
            <select id="section-selector" class="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
              ${sectionOptions.map(opt => `<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</option>`).join("")}
            </select>
          </div>
          <div class="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
            <p class="text-sm text-yellow-800">
              <i class="fas fa-exclamation-triangle mr-2"></i>
              This will block all available seats in the selected section.
            </p>
          </div>
        </div>
      `,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Block Section",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#6b7280",
      customClass: {
        popup: "rounded-xl shadow-2xl",
        confirmButton: "rounded-lg px-6 py-3 font-semibold",
        cancelButton: "rounded-lg px-6 py-3 font-semibold"
      },
      preConfirm: () => {
        const selector = document.getElementById("section-selector");
        return selector ? selector.value : null;
      }
    });

    if (result.isConfirmed && result.value) {
      await this.executeBatchBlockSection(result.value);
    }
  },

  async showSelectByStatusDialog() {
    const Swal = (await import("sweetalert2")).default;

    const result = await Swal.fire({
      title: "Select by Status",
      html: `
        <div class="text-left space-y-4">
          <div>
            <label class="block text-sm font-semibold text-gray-700 mb-2">Select Status</label>
            <select id="status-selector" class="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
              <option value="available">Available</option>
              <option value="blocked">Blocked</option>
            </select>
          </div>
          <div class="bg-blue-50 border border-blue-200 rounded-lg p-3">
            <p class="text-sm text-blue-800">
              <i class="fas fa-info-circle mr-2"></i>
              This will select all seats matching the chosen status.
            </p>
          </div>
        </div>
      `,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Select Seats",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#4f46e5",
      cancelButtonColor: "#6b7280",
      customClass: {
        popup: "rounded-xl shadow-2xl",
        confirmButton: "rounded-lg px-6 py-3 font-semibold",
        cancelButton: "rounded-lg px-6 py-3 font-semibold"
      },
      preConfirm: () => {
        const selector = document.getElementById("status-selector");
        return selector ? selector.value : null;
      }
    });

    if (result.isConfirmed && result.value) {
      this.executeBatchSelectByStatus(result.value);
    }
  },

  generateRowOptions() {
    const performance = this._currentPerformance;
    if (!performance || !performance.seatMap) {
      return [];
    }

    const seatMap = performance.seatMap;
    const rowSet = new Set();

    if (seatMap.indexMap && typeof seatMap.indexMap === "object") {
      Object.values(seatMap.indexMap).forEach(seatData => {
        if (seatData.row) {
          rowSet.add(seatData.row);
        }
      });
    } else if (seatMap.rows) {
      const rows = parseInt(seatMap.rows) || 0;
      for (let i = 0; i < rows; i++) {
        const rowLetter = String.fromCharCode(65 + i);
        rowSet.add(rowLetter);
      }
    }

    const sortedRows = Array.from(rowSet).sort();

    return sortedRows.map(row => ({
      value: row,
      label: `Row ${row}`
    }));
  },

  generateSectionOptions() {
    const venue = this._currentVenue;
    if (!venue || !venue.layout || !venue.layout.sections) {
      return [];
    }

    const sections = venue.layout.sections;

    if (!Array.isArray(sections) || sections.length === 0) {
      return [];
    }

    return sections.map(section => ({
      value: section.name || section.id,
      label: section.name || section.id || "Unnamed Section"
    }));
  },

  async executeBatchBlockRow(rowIdentifier) {
    const container = document.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    const seatElements = container.querySelectorAll(".seat, .interactive-seat");
    const seatsToBlock = [];

    seatElements.forEach(seatElement => {
      const fullId = seatElement.getAttribute("data-full-id");
      const status = seatElement.getAttribute("data-status");

      if (!fullId) {
        return;
      }

      const seatData = this._currentPerformance?.seatMap?.indexMap?.[fullId];
      const seatRow = seatData?.row || fullId.charAt(0);

      if (seatRow === rowIdentifier && (status === "available" || status === "blocked")) {
        seatsToBlock.push(fullId);
      }
    });

    if (seatsToBlock.length === 0) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        notyf.error(`No available seats found in row ${rowIdentifier}`);
      }
      return;
    }

    await this.executeBatchOperationWithProgress(
      seatsToBlock,
      "blocked",
      `Blocking row ${rowIdentifier}`,
      `Row ${rowIdentifier} blocked`
    );
  },

  async executeBatchBlockSection(sectionIdentifier) {
    const container = document.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    const seatElements = container.querySelectorAll(".seat, .interactive-seat");
    const seatsToBlock = [];

    seatElements.forEach(seatElement => {
      const fullId = seatElement.getAttribute("data-full-id");
      const status = seatElement.getAttribute("data-status");

      if (!fullId) {
        return;
      }

      const seatData = this._currentPerformance?.seatMap?.indexMap?.[fullId];
      const seatSection = seatData?.sectionName || seatData?.section;

      if (seatSection === sectionIdentifier && (status === "available" || status === "blocked")) {
        seatsToBlock.push(fullId);
      }
    });

    if (seatsToBlock.length === 0) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        notyf.error(`No available seats found in section ${sectionIdentifier}`);
      }
      return;
    }

    await this.executeBatchOperationWithProgress(
      seatsToBlock,
      "blocked",
      `Blocking section ${sectionIdentifier}`,
      `Section ${sectionIdentifier} blocked`
    );
  },

  executeBatchSelectByStatus(statusFilter) {
    const container = $(".seat-map-container");
    if (!container.length) {
      return;
    }

    this.clearSeatSelection();

    const seatElements = container.find(".seat, .interactive-seat");
    let selectedCount = 0;

    seatElements.each((index, seatElement) => {
      const $seat = $(seatElement);
      const fullId = $seat.attr("data-full-id");

      if (!fullId) {
        return;
      }

      const seatStatus = this._seatStatusMap?.get(fullId);
      const status = seatStatus?.status || $seat.attr("data-status") || "available";

      if (status === statusFilter) {
        this._selectedSeats.push(fullId);
        this.addSeatHighlight(seatElement);
        selectedCount++;
      }
    });

    if (selectedCount === 0) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        notyf.error(`No ${statusFilter} seats found`);
      }
      return;
    }

    this.announceToScreenReader(`${selectedCount} ${statusFilter} seats selected`);

    const Notyf = window.Notyf;
    if (Notyf) {
      const notyf = new Notyf({
        duration: 2000,
        position: { x: "right", y: "top" },
      });
      notyf.success(`${selectedCount} ${statusFilter} seats selected`);
    }

    this.refreshSelectionToolbar();
  },

  applySeatFilter(filter) {
    if (filter === "clear") {
      this.clearSeatFilter();
      return;
    }

    this._seatFilter = filter;

    const container = document.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    const seatElements = container.querySelectorAll(".seat, .interactive-seat");

    seatElements.forEach(seatElement => {
      const status = seatElement.getAttribute("data-status");

      if (!status) {
        return;
      }

      const shouldShow = this.shouldShowSeat(status, filter);

      if (shouldShow) {
        seatElement.style.opacity = "1";
        seatElement.style.filter = "";
        seatElement.style.pointerEvents = "auto";
      } else {
        seatElement.style.opacity = "0.15";
        seatElement.style.filter = "grayscale(100%)";
        seatElement.style.pointerEvents = "none";
      }
    });

    const filterLabels = {
      available: "available",
      blocked: "blocked",
      booked: "booked and reserved",
    };

    const filterLabel = filterLabels[filter] || filter;

    this.announceToScreenReader(`Filter applied: showing only ${filterLabel} seats.`);

    const Notyf = window.Notyf;
    if (Notyf) {
      const notyf = new Notyf({
        duration: 2000,
        position: { x: "right", y: "top" },
      });
      notyf.success(`Showing only ${filterLabel} seats`);
    }
  },

  shouldShowSeat(status, filter) {
    switch (filter) {
      case "available":
        return status === "available";
      case "blocked":
        return status === "blocked";
      case "booked":
        return status === "booked" || status === "reserved";
      default:
        return true;
    }
  },

  clearSeatFilter() {
    this._seatFilter = null;

    const container = document.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    const seatElements = container.querySelectorAll(".seat, .interactive-seat");

    seatElements.forEach(seatElement => {
      seatElement.style.opacity = "1";
      seatElement.style.filter = "";
      seatElement.style.pointerEvents = "auto";
    });

    this.announceToScreenReader("Filters cleared. All seats are now visible.");

    const Notyf = window.Notyf;
    if (Notyf) {
      const notyf = new Notyf({
        duration: 2000,
        position: { x: "right", y: "top" },
      });
      notyf.success("Filters cleared");
    }
  },

  reapplySeatFilter() {
    if (!this._seatFilter) {
      return;
    }

    const container = document.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    const seatElements = container.querySelectorAll(".seat, .interactive-seat");

    seatElements.forEach(seatElement => {
      const status = seatElement.getAttribute("data-status");

      if (!status) {
        return;
      }

      const shouldShow = this.shouldShowSeat(status, this._seatFilter);

      if (shouldShow) {
        seatElement.style.opacity = "1";
        seatElement.style.filter = "";
        seatElement.style.pointerEvents = "auto";
      } else {
        seatElement.style.opacity = "0.15";
        seatElement.style.filter = "grayscale(100%)";
        seatElement.style.pointerEvents = "none";
      }
    });
  },

  async executeBatchOperationWithProgress(seatIds, status, progressMessage, successMessage) {
    if (!seatIds || seatIds.length === 0) {
      return;
    }

    const Swal = (await import("sweetalert2")).default;

    const batchSize = 50;
    const totalBatches = Math.ceil(seatIds.length / batchSize);
    let completedBatches = 0;
    let successCount = 0;
    let failCount = 0;

    if (seatIds.length > batchSize) {
      Swal.fire({
        title: progressMessage,
        html: `
          <div class="space-y-4">
            <div class="text-sm text-gray-600">Processing ${seatIds.length} seats...</div>
            <div class="w-full bg-gray-200 rounded-full h-4 overflow-hidden">
              <div id="progress-bar" class="bg-indigo-600 h-4 rounded-full transition-all duration-300" style="width: 0%"></div>
            </div>
            <div id="progress-text" class="text-sm font-semibold text-gray-700">0%</div>
          </div>
        `,
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => {
          Swal.showLoading();
        }
      });
    }

    for (let i = 0; i < seatIds.length; i += batchSize) {
      const batch = seatIds.slice(i, i + batchSize);

      try {
        await this.updateSeatStatus(batch, status);
        successCount += batch.length;
      } catch (error) {
        console.error(`Batch operation failed for batch ${completedBatches + 1}:`, error);
        failCount += batch.length;
      }

      completedBatches++;

      if (seatIds.length > batchSize) {
        const progressPercentage = Math.round((completedBatches / totalBatches) * 100);
        const progressBar = document.getElementById("progress-bar");
        const progressText = document.getElementById("progress-text");

        if (progressBar) {
          progressBar.style.width = `${progressPercentage}%`;
        }

        if (progressText) {
          progressText.textContent = `${progressPercentage}%`;
        }
      }
    }

    if (seatIds.length > batchSize) {
      Swal.close();
    }

    const Notyf = window.Notyf;
    if (Notyf) {
      const notyf = new Notyf({
        duration: 4000,
        position: { x: "right", y: "top" },
      });

      if (failCount === 0) {
        notyf.success(`${successMessage}: ${successCount} seat(s) updated successfully`);
      } else if (successCount > 0) {
        notyf.error(`Partial success: ${successCount} succeeded, ${failCount} failed`);
      } else {
        notyf.error(`Operation failed: ${failCount} seat(s) could not be updated`);
      }
    }

    this.announceToScreenReader(`Batch operation complete. ${successCount} seats updated, ${failCount} failed.`);
  },

  async handleToolbarAction(action) {
    if (this._selectedSeats.length === 0) {
      return;
    }

    const Notyf = window.Notyf;
    const notyf = Notyf ? new Notyf({
      duration: 3000,
      position: { x: "right", y: "top" },
    }) : null;

    switch (action) {
      case "block":
        await this.updateSeatStatus(this._selectedSeats, "blocked");
        break;

      case "unblock":
        await this.updateSeatStatus(this._selectedSeats, "available");
        break;

      case "clear":
        this.clearSeatSelection();
        this.refreshSelectionToolbar();
        break;

      default:
        console.warn(`Unknown toolbar action: ${action}`);
    }
  },

  async updateSeatStatus(seatIds, status, trackInUndoStack = true) {
    if (!seatIds || seatIds.length === 0) {
      return;
    }

    if (!this._selectedShowtimeId) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        notyf.error("No showtime selected");
      }
      return;
    }

    const performanceId = this._currentPerformance?.id;
    if (!performanceId) {
      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        notyf.error("Invalid performance data");
      }
      return;
    }

    const container = document.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    const previousStates = new Map();
    seatIds.forEach(seatId => {
      const seatElement = container.querySelector(`[data-full-id="${seatId}"]`);
      if (seatElement) {
        const currentStatus = seatElement.getAttribute("data-status");
        const rect = seatElement.querySelector("rect");
        const currentFill = rect ? rect.getAttribute("fill") : null;
        previousStates.set(seatId, { status: currentStatus, fill: currentFill, element: seatElement });
      }
    });

    this.showSeatUpdateLoading(seatIds);

    try {
      const response = await fetch(
        `/api/performances/${performanceId}/seats/batch-update`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            showtimeId: this._selectedShowtimeId,
            seatIds: seatIds,
            status: status,
          }),
        }
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Failed to update seats: ${response.statusText}`);
      }

      const result = await response.json();

      this.updateSeatColorsImmediately(seatIds, status);

      if (this._seatStatusMap) {
        seatIds.forEach(seatId => {
          const existingStatus = this._seatStatusMap.get(seatId);
          if (existingStatus) {
            existingStatus.status = status;
          } else {
            this._seatStatusMap.set(seatId, { status: status });
          }
        });
      }

      if (trackInUndoStack) {
        const previousStatusValues = Array.from(previousStates.values()).map(s => s.status);
        const mostCommonPreviousStatus = previousStatusValues.length > 0
          ? previousStatusValues.sort((a, b) =>
              previousStatusValues.filter(v => v === a).length - previousStatusValues.filter(v => v === b).length
            ).pop()
          : "available";

        this.pushToUndoStack(seatIds, mostCommonPreviousStatus, status);
      }

      this.clearSeatSelection();
      this.refreshSelectionToolbar();

      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 3000,
          position: { x: "right", y: "top" },
        });
        const statusLabel = status === "blocked" ? "blocked" : "made available";
        notyf.success(`${result.updated || seatIds.length} seat(s) ${statusLabel} successfully`);
      }

      this.announceToScreenReader(`${seatIds.length} seats updated to ${status}`);

      this.updateShowtimeStats();
      this.updateStatisticsPanel();

    } catch (error) {
      console.error("Failed to update seat status:", error);

      this.revertSeatVisuals(previousStates);

      const Notyf = window.Notyf;
      if (Notyf) {
        const notyf = new Notyf({
          duration: 4000,
          position: { x: "right", y: "top" },
        });
        notyf.error(error.message || "Failed to update seats. Please try again.");
      }

      this.announceToScreenReader(`Failed to update seats: ${error.message}`);
    }
  },

  showSeatUpdateLoading(seatIds) {
    const container = document.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    seatIds.forEach(seatId => {
      const seatElement = container.querySelector(`[data-full-id="${seatId}"]`);
      if (seatElement) {
        const rect = seatElement.querySelector("rect");
        if (rect) {
          rect.classList.add("seat-updating");
          rect.style.opacity = "0.6";
          rect.style.animation = "pulse 1s ease-in-out infinite";
        }
      }
    });
  },

  updateSeatColorsImmediately(seatIds, status) {
    const container = document.querySelector(".seat-map-container");
    if (!container) {
      return;
    }

    const newColor = getSeatColor(status);

    seatIds.forEach(seatId => {
      const seatElement = container.querySelector(`[data-full-id="${seatId}"]`);
      if (seatElement) {
        const rect = seatElement.querySelector("rect");
        if (rect) {
          rect.classList.remove("seat-updating");
          rect.style.opacity = "1";
          rect.style.animation = "";
          rect.setAttribute("fill", newColor);
          seatElement.setAttribute("data-status", status);

          seatElement.classList.add("seat-updated");
          setTimeout(() => {
            seatElement.classList.remove("seat-updated");
          }, 1000);
        }
      }
    });

    if (this._seatFilter) {
      this.reapplySeatFilter();
    }
  },

  revertSeatVisuals(previousStates) {
    previousStates.forEach((state, seatId) => {
      const seatElement = state.element;
      if (seatElement) {
        const rect = seatElement.querySelector("rect");
        if (rect) {
          rect.classList.remove("seat-updating");
          rect.style.opacity = "1";
          rect.style.animation = "";

          if (state.fill) {
            rect.setAttribute("fill", state.fill);
          }
          if (state.status) {
            seatElement.setAttribute("data-status", state.status);
          }
        }
      }
    });
  },

  refreshSelectionToolbar() {
    const container = document.getElementById("performance-details-container");
    if (container) {
      const existingToolbar = document.getElementById("selection-toolbar");
      if (existingToolbar) {
        existingToolbar.remove();
      }

      if (this._selectedSeats.length > 0) {
        const toolbarHtml = this.renderSelectionToolbar();
        container.insertAdjacentHTML("beforeend", toolbarHtml);
        this.attachSelectionToolbarHandlers();
      }
    }
  },
};
