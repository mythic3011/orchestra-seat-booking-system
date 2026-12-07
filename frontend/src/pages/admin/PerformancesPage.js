
import dayjs from "dayjs";
import page from "page";
import Swal from "sweetalert2";

import { SYSTEM_TICKET_TYPE_IDS } from "@/store/constants.js";
import {
  createModal,
  openModal,
  closeModal,
  initImageUpload,
  getImageDataURL,
  createTemplateSelector,
  initTemplateSelector,
  createZoneEditor,
  showZoneEditorDialog,
  SeatMap,
  SeatLayoutCustomizer,
  PerformanceFormSections,
  FormComponents,
  admin,
} from "@components/index.js";
import { PerformanceFilter } from "@components/PerformanceFilter.js";
import { getTierBadge } from "@config/tierConfig.js";
import { ResponseExtractor, ticketTypeService, templateService, venueService, performanceAPI, venueAPI, handleApiError, storage } from "@services/index.js";
import { bookingService } from "@services/bookingService.js";
import { attachSeatTooltipListeners } from "@utils/booking/seatTooltip.js";
import { getPerformanceImageUrl, getImageFallbackSvg } from "@utils/imageUtils.js";
import { initializeSeatDetails } from "@utils/booking/seatUtils.js";
import { showtimeManager } from "@utils/booking/showtimeManager.js";
import {
  getSectionColor,
  getSeatStatusColor,
  SwalColors,
} from "@utils/colors.js";
import { createDebounceSearch } from "@utils/data/filters.js";
import { performanceUtils } from "@utils/performanceUtils.js";
import { getDisplayLabel } from "@utils/seatIdHelper.js";
import { getStatusBadge } from "@utils/status.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";
import { performanceHelperMethods } from "./performances/helpers.js";
import { performanceListMethods } from "./performances/listView.js";
import { showtimeEditorMethods } from "./performances/showtimeEditor.js";
import { performanceWizardMethods } from "./performances/wizard.js";
import { performanceDetailMethods } from "./performances/details.js";
import { seatTemplateMethods } from "./performances/seatTemplates.js";

const { PerformanceDetails, ShowtimeManager, PerformanceWizardHandler, openQuickEdit, ShowtimeAvailabilityBadge } = admin;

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

export default {
  title: "Manage Performances | Admin",

  currentPerformance: null,
  showtimes: [],
  groupDiscounts: [],
  ticketTypes: [],
  venues: [],
  performanceFilter: null,
  ...performanceHelperMethods,
  async render() {
    return `
      <main class="container mx-auto px-4 py-8">
        <div class="flex justify-between items-center mb-8">
          <div>
            <h1 class="text-3xl font-bold text-gray-900">
              <i class="fas fa-music text-indigo-600 mr-3"></i>Performance Management
            </h1>
            <p class="text-gray-600 mt-2">Create and manage orchestral performances</p>
          </div>
          <div class="flex gap-2">
            <button
              id="addPerformanceBtn"
              class="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 shadow-md transition-colors flex items-center gap-2"
            >
              <i class="fas fa-plus"></i>
              <span>Create Performance</span>
            </button>
          </div>
        </div>

        <div id="performanceFilterContainer"></div>

        <div class="bg-white rounded-lg shadow-md overflow-x-auto overflow-y-visible">
          <table class="min-w-full divide-y divide-gray-200">
            <thead class="bg-gray-50">
              <tr>
                <th class="px-6 py-3 text-left text-xs font-bold text-gray-700 uppercase">Image</th>
                <th class="px-6 py-3 text-left text-xs font-bold text-gray-700 uppercase">Title</th>
                <th class="px-6 py-3 text-left text-xs font-bold text-gray-700 uppercase">Venue</th>
                <th class="px-6 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                <th class="px-6 py-3 text-left text-xs font-bold text-gray-700 uppercase">Availability</th>
                <th class="px-6 py-3 text-left text-xs font-bold text-gray-700 uppercase">Status</th>
                <th class="px-6 py-3 text-left text-xs font-bold text-gray-700 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody id="performancesTable" class="divide-y divide-gray-200"></tbody>
          </table>
        </div>

        <div id="performanceModalContainer"></div>
      </main>
    `;
  },

  async afterRender() {
    this.cleanup();
    const table = document.getElementById("performancesTable");
    const filterContainer = document.getElementById("performanceFilterContainer");
    if (!table || !filterContainer) { return; }
    const state = { table, filterContainer };
    this._loadState = state;
    const isCurrent = () => this.isCurrentList(state);
    try {
      const ticketTypes = await ticketTypeService.getAll();
      if (!isCurrent()) { return; }
      const [performancesResponse, venuesResponse] = await Promise.all([
        performanceAPI.getAll(),
        venueAPI.getAll(),
      ]);
      if (!isCurrent()) { return; }
      this.ticketTypes = ticketTypes;
      this.performances = ResponseExtractor.extract(
        performancesResponse,
        "performances"
      );
      this.venues = ResponseExtractor.extract(venuesResponse, "venues");

      this.performanceFilter = new PerformanceFilter(filterContainer, {
        enableURLSync: true,
        debounceDelay: 300,
        showGenreFilter: false,
        showStatusFilter: true,
        showDateFilter: true,
        showVenueFilter: true,
        venues: this.venues,
        performances: this.performances,
      });

      const filter = this.performanceFilter;
      filter.render();

      filter.onFilterChange(() => {
        if (!isCurrent() || this.performanceFilter !== filter) { return; }
        const filtered = filter.applyFilters(this.performances);
        this.displayPerformances(filtered);
      });

      this.displayPerformances(filter.applyFilters(this.performances));
      this.setupEventListeners();
    } catch (error) {
      if (!isCurrent()) { return; }
      console.error("Error loading performances:", error);
      handleApiError(error, "Failed to load performances");
    }
  },


  isCurrentList(state) {
    return Boolean(state) && this._loadState === state &&
      document.getElementById("performancesTable") === state.table &&
      document.getElementById("performanceFilterContainer") === state.filterContainer;
  },

  async refreshPerformances(state) {
    const filter = this.performanceFilter;
    if (!this.isCurrentList(state) || !filter) { return; }
    const refresh = {};
    this._refreshState = refresh;
    const isCurrent = () => this.isCurrentList(state) &&
      this.performanceFilter === filter && this._refreshState === refresh;
    try {
      const response = await performanceAPI.getAll();
      if (!isCurrent()) { return; }
      const performances = ResponseExtractor.extract(response, "performances");
      filter.setPerformances(performances);
      this.performances = performances;
      this.displayPerformances(filter.applyFilters(performances));
    } catch (error) {
      if (isCurrent()) { throw error; }
    }
  },

  cleanup() {
    this._loadState = null;
    this._refreshState = null;
    this.performanceFilter?.destroy();
    this.performanceFilter = null;
    this.cleanupListEvents();
    if (window.PerformancesPage === this) { delete window.PerformancesPage; }
  },

  ...performanceListMethods,
  ...showtimeEditorMethods,
  ...performanceWizardMethods,
  ...performanceDetailMethods,
  ...seatTemplateMethods,
};
