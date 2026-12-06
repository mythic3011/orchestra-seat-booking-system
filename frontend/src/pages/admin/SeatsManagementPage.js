import dayjs from "dayjs";
import Swal from "sweetalert2";

import { createModal, openModal, closeModal } from "@components/Modal.js";
import { SeatMap } from "@components/SeatMap.js";
import { performanceService } from "@services/performanceService.js";
import { bookingService } from "@services/bookingService.js";
import { getSeatColor, buildSeatDetails, buildSeatStatusMap, formatBookingTooltip } from "@utils/seatStatusCalculator.js";
import { getSeatStatusColor, getSectionColor } from "@utils/colors.js";
import { seatUtils } from "@utils/booking/seatUtils.js";
import { initializeSeatDetails } from "@utils/booking/seatUtils.js";
import { initSeatMapPanzoom } from "@utils/panzoomSeatMap.js";
import { reportingUtils } from "@utils/reports/reporting.js";
import { keyboard } from "@utils/ui/keyboard.js";
import { notify } from "@utils/ui/notification.js";
import { URLQueryManager } from "@utils/core/URLQueryManager.js";
import { SeatMapTooltip } from "@utils/ui/seatMapTooltip.js";
import { seatDataMethods } from "./seatsManagement/data.js";
import { seatMapViewMethods } from "./seatsManagement/map.js";
import { seatEditingMethods } from "./seatsManagement/editing.js";

export default {
  title: "Seat Management | Admin",

  selectedPerformance: null,
  selectedShowtime: null,
  selectedSeats: [],
  panzoomInstance: null,
  urlQueryManager: null,
  unsubscribeURLChanges: null,
  bookingsData: null,
  seatStatusMap: null,
  bookingsLoading: false,
  bookingsLoaded: false,
  mainViewTooltip: null,
  editModalTooltip: null,

  async render() {
    return `
      <main class="container mx-auto px-4 py-8">
        <div class="mb-8">
          <h1 class="text-3xl font-bold text-gray-900">
            <i class="fas fa-chair text-indigo-600 mr-3"></i>Seat Management
          </h1>
          <p class="text-gray-600 mt-2">Manage seat layouts, availability, and configurations for all performances</p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-1">
            <div class="bg-white rounded-lg shadow-md p-6 sticky top-4">
              <h2 class="text-lg font-semibold text-gray-900 mb-4">
                <i class="fas fa-filter text-indigo-600 mr-2"></i>Filter & Select
              </h2>

              <div class="space-y-4">
                <div>
                  <label class="block text-sm font-medium text-gray-700 mb-2">Performance</label>
                  <select id="performanceSelect" class="text-black w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500">
                    <option value="">Select a performance...</option>
                  </select>
                </div>

                <div id="showtimeSelectContainer" class="hidden">
                  <label class="block text-sm font-medium text-gray-700 mb-2">Showtime</label>
                  <select id="showtimeSelect" class="text-black w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500">
                    <option value="">Select a showtime...</option>
                  </select>
                </div>

                <div id="statsContainer" class="hidden">
                  <div class="bg-indigo-50 rounded-lg p-4 space-y-3">
                    <div class="flex justify-between text-sm">
                      <span class="text-gray-600">Total Seats:</span>
                      <span class="font-bold text-indigo-600" id="totalSeats">0</span>
                    </div>
                    <div class="flex justify-between text-sm">
                      <span class="text-gray-600">Available:</span>
                      <span class="font-bold text-green-600" id="availableSeats">0</span>
                    </div>
                    <div class="flex justify-between text-sm">
                      <span class="text-gray-600">Blocked:</span>
                      <span class="font-bold text-red-600" id="blockedSeats">0</span>
                    </div>
                    <div id="dynamicStats"></div>
                  </div>
                </div>

                <div id="actionsContainer" class="hidden space-y-2">
                  <button id="editSeatsBtn" class="w-full px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors">
                    <i class="fas fa-edit mr-2"></i>Edit Individual Seats
                  </button>
                  <button id="advancedSelectionBtn" class="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
                    <i class="fas fa-mouse-pointer mr-2"></i>Advanced Selection
                  </button>
                  <button id="batchOperationsBtn" class="w-full px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors">
                    <i class="fas fa-layer-group mr-2"></i>Batch Operations
                  </button>
                  <button id="generateReportBtn" class="w-full px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors">
                    <i class="fas fa-chart-bar mr-2"></i>Generate Report
                  </button>
                  <button id="exportSeatsBtn" class="w-full px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors">
                    <i class="fas fa-download mr-2"></i>Export Seat Map
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="lg:col-span-2">
            <div class="bg-white rounded-lg shadow-md p-6">
              <div class="flex justify-between items-center mb-6">
                <h2 class="text-lg font-semibold text-gray-900">
                  <i class="fas fa-map-marked-alt text-indigo-600 mr-2"></i>Seat Map
                </h2>
                <div id="selectedCountBadge" class="hidden px-3 py-1 bg-yellow-100 text-yellow-800 rounded-full text-sm font-semibold">
                  <span id="selectedCount">0</span> Selected
                </div>
              </div>

              <div id="seatMapContainer" class="flex justify-center items-center min-h-[400px]">
                <div class="text-center text-gray-400">
                  <i class="fas fa-chair text-6xl mb-4"></i>
                  <p class="text-lg">Select a performance and showtime to view the seat map</p>
                </div>
              </div>

              <div id="legendContainer" class="hidden mt-6 flex flex-wrap gap-4 justify-center text-sm"></div>
            </div>
          </div>
        </div>
      </main>
    `;
  },

  async afterRender() {
    this.initURLQueryManager();
    await this.loadPerformances();
    this.setupEventListeners();
    this.setupKeyboardShortcuts();
    await this.handleURLParameters();
  },

  ...seatDataMethods,
  ...seatMapViewMethods,
  ...seatEditingMethods,
};
