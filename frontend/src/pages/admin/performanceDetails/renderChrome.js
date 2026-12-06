import { hasShowtimeId } from "@utils/bookingInventory.js";
import { buildSeatStatusMap, calculateBookingStatistics } from "@utils/seatStatusCalculator.js";
import dayjs from "dayjs";
import { getPerformanceImageUrl, getImageFallbackSvg } from "@utils/imageUtils.js";
import { escapeHtml } from "@utils/utils.js";

export const renderChromeMethods = {
  renderLoadingPage() {
    return `
      <div id="performance-details-container" class="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 flex items-center justify-center p-4">
        <div class="text-center max-w-md">
          <div class="inline-flex items-center justify-center w-24 h-24 rounded-full bg-white shadow-lg mb-6">
            <i class="fas fa-spinner fa-spin text-5xl text-indigo-600"></i>
          </div>
          <h2 class="text-2xl text-gray-900 font-bold mb-2">Loading Performance Details</h2>
          <p class="text-base text-gray-600">Please wait while we fetch the information...</p>
          <div class="mt-6 flex items-center justify-center gap-2">
            <div class="w-2 h-2 bg-indigo-600 rounded-full animate-bounce" style="animation-delay: 0ms;"></div>
            <div class="w-2 h-2 bg-indigo-600 rounded-full animate-bounce" style="animation-delay: 150ms;"></div>
            <div class="w-2 h-2 bg-indigo-600 rounded-full animate-bounce" style="animation-delay: 300ms;"></div>
          </div>
        </div>
      </div>
    `;
  },

  renderPage() {
    return `
      <div id="performance-details-container" class="min-h-screen bg-gray-50">
        ${this.renderPageContent()}
      </div>
    `;
  },

  renderPageContent() {
    const performance = this._currentPerformance;
    const venue = this._currentVenue;

    return `
      ${this.renderSkipLinks()}
      ${this.renderPageHeader()}
      ${this.renderEditModeToolbar()}
      ${this.renderSelectionToolbar()}

      <div class="container mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        <div id="main-content" class="space-y-6 lg:space-y-8 max-w-7xl mx-auto ${this._selectedShowtimeId ? "lg:pr-80" : ""}">
          ${this.renderPerformanceInfo(performance, venue)}
          ${this.renderShowtimesList()}
          ${this.renderSeatMapViewer()}
        </div>
      </div>

      <!-- Screen reader announcements -->
      <div id="sr-announcements" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>
    `;
  },

  renderEditModeToolbar() {
    const visibilityClass = this._selectedShowtimeId ? "lg:block" : "lg:hidden";

    return `
      <div id="edit-mode-toolbar" class="hidden ${visibilityClass} fixed top-20 right-6 z-50 bg-white rounded-xl shadow-xl border border-gray-200 p-4 space-y-3 w-72 transition-all">
        <div class="flex items-center gap-2 pb-3 border-b border-gray-200">
          <div class="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
          <span class="text-sm font-semibold text-gray-900">Seat Management</span>
        </div>

        <div class="space-y-2">
          <button
            id="select-all-seats"
            class="w-full px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium transition-colors flex items-center gap-2"
          >
            <i class="fas fa-check-double"></i>
            <span>Select All Available</span>
          </button>

          <button
            id="select-all-blocked"
            class="w-full px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium transition-colors flex items-center gap-2"
          >
            <i class="fas fa-ban text-red-500"></i>
            <span>Select All Blocked</span>
          </button>

          <button
            id="clear-selection"
            class="w-full px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium transition-colors flex items-center gap-2"
          >
            <i class="fas fa-times-circle"></i>
            <span>Clear Selection</span>
          </button>

          <div class="relative">
            <button
              id="batch-operations-btn"
              class="w-full px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium transition-colors flex items-center justify-between"
            >
              <span class="flex items-center gap-2">
                <i class="fas fa-layer-group"></i>
                <span>Batch Operations</span>
              </span>
              <i class="fas fa-chevron-down text-xs"></i>
            </button>
            <div id="batch-operations-menu" class="hidden absolute top-full left-0 right-0 mt-1 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-10">
              <button class="batch-op-item w-full px-3 py-2 text-left text-sm hover:bg-gray-50 transition-colors" data-action="block-row">
                <i class="fas fa-minus-circle text-red-500 mr-2"></i>
                Block Row
              </button>
              <button class="batch-op-item w-full px-3 py-2 text-left text-sm hover:bg-gray-50 transition-colors" data-action="block-section">
                <i class="fas fa-ban text-red-500 mr-2"></i>
                Block Section
              </button>
              <button class="batch-op-item w-full px-3 py-2 text-left text-sm hover:bg-gray-50 transition-colors" data-action="select-by-status">
                <i class="fas fa-filter text-blue-500 mr-2"></i>
                Select by Status
              </button>
            </div>
          </div>

          <div class="relative">
            <button
              id="filter-seats-btn"
              class="w-full px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium transition-colors flex items-center justify-between"
            >
              <span class="flex items-center gap-2">
                <i class="fas fa-filter"></i>
                <span>Filter View</span>
              </span>
              <i class="fas fa-chevron-down text-xs"></i>
            </button>
            <div id="filter-seats-menu" class="hidden absolute top-full left-0 right-0 mt-1 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-10">
              <button class="filter-item w-full px-3 py-2 text-left text-sm hover:bg-gray-50 transition-colors" data-filter="available">
                <i class="fas fa-check-circle text-green-500 mr-2"></i>
                Show Only Available
              </button>
              <button class="filter-item w-full px-3 py-2 text-left text-sm hover:bg-gray-50 transition-colors" data-filter="blocked">
                <i class="fas fa-ban text-red-500 mr-2"></i>
                Show Only Blocked
              </button>
              <button class="filter-item w-full px-3 py-2 text-left text-sm hover:bg-gray-50 transition-colors" data-filter="booked">
                <i class="fas fa-ticket-alt text-gray-600 mr-2"></i>
                Show Only Booked
              </button>
              <div class="border-t border-gray-200 my-1"></div>
              <button class="filter-item w-full px-3 py-2 text-left text-sm hover:bg-gray-50 transition-colors" data-filter="clear">
                <i class="fas fa-times-circle text-gray-500 mr-2"></i>
                Clear Filters
              </button>
            </div>
          </div>
        </div>

        <div class="pt-3 border-t border-gray-200 space-y-2">
          <div class="text-xs text-gray-500 space-y-1">
            <div><kbd class="px-1.5 py-0.5 bg-gray-100 rounded text-xs">Esc</kbd> Clear Selection</div>
            <div><kbd class="px-1.5 py-0.5 bg-gray-100 rounded text-xs">${this.getModifierKeyLabel()}+A</kbd> Select All</div>
            <div><kbd class="px-1.5 py-0.5 bg-gray-100 rounded text-xs">B</kbd> Block Selected</div>
            <div><kbd class="px-1.5 py-0.5 bg-gray-100 rounded text-xs">U</kbd> Unblock Selected</div>
            <div><kbd class="px-1.5 py-0.5 bg-gray-100 rounded text-xs">${this.getModifierKeyLabel()}+Z</kbd> Undo</div>
            <div><kbd class="px-1.5 py-0.5 bg-gray-100 rounded text-xs">${this.getModifierKeyLabel()}+Shift+Z</kbd> Redo</div>
          </div>
        </div>
      </div>
    `;
  },

  renderSelectionToolbar() {
    const selectedCount = this._selectedSeats.length;

    if (selectedCount === 0) {
      return "";
    }

    return `
      <div id="selection-toolbar" class="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-white rounded-lg shadow-2xl border border-gray-200 px-6 py-4 flex items-center gap-6 z-50 animate-slide-up">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center">
            <span class="text-sm font-bold text-indigo-600">${selectedCount}</span>
          </div>
          <span class="text-sm font-medium text-gray-700">${selectedCount === 1 ? "seat" : "seats"} selected</span>
        </div>

        <div class="h-6 w-px bg-gray-300"></div>

        <div class="flex gap-2">
          <button
            id="toolbar-block-btn"
            data-action="block"
            class="px-4 py-2 bg-red-500 text-white rounded-lg text-sm font-medium hover:bg-red-600 transition-colors flex items-center gap-2 shadow-sm"
          >
            <i class="fas fa-ban"></i>
            <span>Block</span>
          </button>
          <button
            id="toolbar-unblock-btn"
            data-action="unblock"
            class="px-4 py-2 bg-green-500 text-white rounded-lg text-sm font-medium hover:bg-green-600 transition-colors flex items-center gap-2 shadow-sm"
          >
            <i class="fas fa-check-circle"></i>
            <span>Make Available</span>
          </button>
          <button
            id="toolbar-clear-btn"
            data-action="clear"
            class="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-300 transition-colors flex items-center gap-2"
          >
            <i class="fas fa-times"></i>
            <span>Clear</span>
          </button>
        </div>
      </div>
      <style>
        @keyframes slide-up {
          from {
            transform: translate(-50%, 20px);
            opacity: 0;
          }
          to {
            transform: translate(-50%, 0);
            opacity: 1;
          }
        }
        .animate-slide-up {
          animation: slide-up 0.3s ease-out;
        }
      </style>
    `;
  },

  renderSkipLinks() {
    return `
      <div class="skip-links">
        <a href="#performance-info" class="skip-link">Skip to performance information</a>
        <a href="#showtimes-section" class="skip-link">Skip to showtimes</a>
        <a href="#seat-map-section" class="skip-link">Skip to seat map</a>
      </div>
      <style>
        .skip-links {
          position: absolute;
          top: -100px;
          left: 0;
          z-index: 9999;
        }
        .skip-link {
          position: absolute;
          left: -10000px;
          top: auto;
          width: 1px;
          height: 1px;
          overflow: hidden;
          background: #4f46e5;
          color: white;
          padding: 0.75rem 1.5rem;
          text-decoration: none;
          border-radius: 0 0 0.5rem 0;
          font-weight: 600;
        }
        .skip-link:focus {
          position: static;
          width: auto;
          height: auto;
          left: 0;
          top: 0;
          overflow: visible;
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
        }
        .sr-only {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: 0;
          margin: -1px;
          overflow: hidden;
          clip: rect(0, 0, 0, 0);
          white-space: nowrap;
          border-width: 0;
        }
        .seat.selected rect,
        .interactive-seat.selected rect {
          stroke: #eab308;
          stroke-width: 3;
          filter: drop-shadow(0 0 4px rgba(234, 179, 8, 0.5));
        }
        .seat.selectable:hover rect,
        .interactive-seat.selectable:hover rect {
          filter: brightness(1.1);
          cursor: pointer;
        }
        .seat.non-selectable:hover,
        .interactive-seat.non-selectable:hover {
          cursor: not-allowed;
        }
        @keyframes pulse {
          0%, 100% {
            opacity: 0.6;
          }
          50% {
            opacity: 1;
          }
        }
        .seat-updating {
          animation: pulse 1s ease-in-out infinite;
        }
        .seat-updated {
          animation: flash-success 1s ease-in-out;
        }
        @keyframes flash-success {
          0%, 100% {
            opacity: 1;
          }
          50% {
            opacity: 0.6;
            filter: brightness(1.3);
          }
        }
      </style>
    `;
  },

  renderPageHeader() {
    return `
      <div class="fixed left-6 top-24 z-40 hidden lg:flex flex-col gap-3">
        <button
          id="back-to-performances"
          class="flex items-center justify-center w-12 h-12 bg-white text-gray-700 hover:text-indigo-600 hover:bg-indigo-50 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 group"
          aria-label="Back to performances list"
          title="Back to Performances"
        >
          <svg class="w-5 h-5 group-hover:-translate-x-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/>
          </svg>
        </button>
      </div>

      <div class="lg:hidden bg-white border-b border-gray-200 shadow-sm sticky top-0 z-50">
        <div class="container mx-auto px-4 py-3">
          <div class="flex items-center justify-between">
            <button
              id="back-to-performances-mobile"
              class="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 rounded-md px-2 py-1 -ml-2"
              aria-label="Back to performances list"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/>
              </svg>
              <span class="text-sm font-medium">Back</span>
            </button>
          </div>
        </div>
      </div>
    `;
  },

  formatValue(value, defaultValue = "–") {
    if (value === null || value === undefined || value === "" || value === "N/A") {
      return escapeHtml(defaultValue);
    }
    if (typeof value === "number" && isNaN(value)) {
      return escapeHtml(defaultValue);
    }
    return escapeHtml(value);
  },

  formatNumber(value, defaultValue = "–") {
    const num = Number(value);
    if (isNaN(num) || num === null || num === undefined) {
      return defaultValue;
    }
    return num;
  },

  renderPerformanceInfo(performance, venue) {
    const ticketTypesHtml = this.renderTicketTypesSection(this._currentTicketTypes);
    const imageUrl = getPerformanceImageUrl(performance.image || performance.imageUrl);

    return `
      <section id="performance-info" class="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden hover:shadow-md transition-shadow" aria-labelledby="performance-info-heading">
        <div class="grid grid-cols-1 lg:grid-cols-5 gap-0">
          <div class="lg:col-span-2 relative h-80 lg:h-auto min-h-[500px] bg-gradient-to-br from-gray-900 to-gray-800">
            ${imageUrl ? `
              <img
                src="${escapeHtml(imageUrl)}"
                alt="${this.formatValue(performance.title, "Performance")}"
                class="w-full h-full object-cover opacity-95"
                onerror="this.onerror=null; this.src='${getImageFallbackSvg()}';"
              />
              <div class="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent"></div>
            ` : `
              <div class="w-full h-full flex items-center justify-center">
                <i class="fas fa-music text-7xl text-gray-700" aria-hidden="true"></i>
              </div>
            `}
            <div class="absolute top-6 right-6 flex gap-3">
              <button
                id="delete-performance-btn"
                class="p-3.5 bg-red-500/95 backdrop-blur-sm text-white rounded-xl hover:bg-red-600 hover:scale-105 transition-all shadow-lg hover:shadow-xl"
                aria-label="Delete performance"
              >
                <i class="fas fa-trash text-lg" aria-hidden="true"></i>
              </button>
            </div>
          </div>

          <div class="lg:col-span-3 p-8 lg:p-10">
            <div class="mb-8">
              <h1 id="performance-info-heading" class="text-4xl font-bold text-gray-900 mb-3 leading-tight">${this.formatValue(performance.title, "Performance Details")}</h1>
              <div class="flex items-center gap-2 text-lg text-gray-600">
                <i class="fas fa-user-music text-indigo-600" aria-hidden="true"></i>
                <span class="font-medium">${this.formatValue(performance.composer, "Unknown Composer")}</span>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
              <div class="group bg-gradient-to-br from-indigo-50 to-indigo-100/50 rounded-xl p-5 border border-indigo-200 hover:shadow-md transition-all">
                <div class="flex items-start gap-4">
                  <div class="w-12 h-12 bg-indigo-500 rounded-xl flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform">
                    <i class="fas fa-wand-magic-sparkles text-white text-lg" aria-hidden="true"></i>
                  </div>
                  <div class="flex-1 min-w-0">
                    <div class="text-xs text-indigo-700 font-semibold uppercase tracking-wider mb-1">Conductor</div>
                    <div class="text-base font-bold text-gray-900">${this.formatValue(performance.conductor)}</div>
                  </div>
                </div>
              </div>

              <div class="group bg-gradient-to-br from-green-50 to-green-100/50 rounded-xl p-5 border border-green-200 hover:shadow-md transition-all">
                <div class="flex items-start gap-4">
                  <div class="w-12 h-12 bg-green-500 rounded-xl flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform">
                    <i class="fas fa-guitar text-white text-lg" aria-hidden="true"></i>
                  </div>
                  <div class="flex-1 min-w-0">
                    <div class="text-xs text-green-700 font-semibold uppercase tracking-wider mb-1">Genre</div>
                    <div class="text-base font-bold text-gray-900">${this.formatValue(performance.genre)}</div>
                  </div>
                </div>
              </div>

              <div class="group bg-gradient-to-br from-amber-50 to-amber-100/50 rounded-xl p-5 border border-amber-200 hover:shadow-md transition-all">
                <div class="flex items-start gap-4">
                  <div class="w-12 h-12 bg-amber-500 rounded-xl flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform">
                    <i class="fas fa-clock text-white text-lg" aria-hidden="true"></i>
                  </div>
                  <div class="flex-1 min-w-0">
                    <div class="text-xs text-amber-700 font-semibold uppercase tracking-wider mb-1">Duration</div>
                    <div class="text-base font-bold text-gray-900">${this.formatValue(performance.duration)} ${performance.duration ? "min" : ""}</div>
                  </div>
                </div>
              </div>

              <div class="group bg-gradient-to-br from-rose-50 to-rose-100/50 rounded-xl p-5 border border-rose-200 hover:shadow-md transition-all">
                <div class="flex items-start gap-4">
                  <div class="w-12 h-12 bg-rose-500 rounded-xl flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform">
                    <i class="fas fa-map-marker-alt text-white text-lg" aria-hidden="true"></i>
                  </div>
                  <div class="flex-1 min-w-0">
                    <div class="text-xs text-rose-700 font-semibold uppercase tracking-wider mb-1">Venue</div>
                    <div class="text-base font-bold text-gray-900">${this.formatValue(venue?.name || venue)}</div>
                  </div>
                </div>
              </div>
            </div>

            <div class="space-y-4">
              <div class="flex items-center gap-2">
                <div class="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                  <i class="fas fa-align-left text-gray-600" aria-hidden="true"></i>
                </div>
                <h3 class="text-sm font-bold text-gray-700 uppercase tracking-wider">About This Performance</h3>
              </div>
              <div class="relative bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/30 rounded-2xl p-8 border border-slate-200 shadow-sm">
                <div class="absolute top-4 left-4 text-indigo-200 opacity-20">
                  <i class="fas fa-quote-left text-4xl" aria-hidden="true"></i>
                </div>
                <div class="relative z-10">
                  <p class="text-gray-800 leading-relaxed whitespace-pre-wrap text-base font-light">
                    ${this.formatValue(performance.description, "No description available")}
                  </p>
                </div>
                <div class="absolute bottom-4 right-4 text-indigo-200 opacity-20">
                  <i class="fas fa-quote-right text-4xl" aria-hidden="true"></i>
                </div>
              </div>
            </div>

            ${ticketTypesHtml}
          </div>
        </div>
      </section>
    `;
  },



  renderShowtimesList() {
    const showtimes = this._currentShowtimes;

    if (!showtimes || showtimes.length === 0) {
      return `
        <section id="showtimes-section" class="bg-white rounded-xl shadow-md border border-gray-100 p-6 lg:p-8" aria-labelledby="showtimes-heading">
          <h2 id="showtimes-heading" class="text-lg sm:text-xl font-bold text-gray-900 mb-6 flex items-center gap-2 pb-3 border-b border-gray-200">
            <i class="fas fa-calendar text-indigo-600" aria-hidden="true"></i>
            <span>Showtimes</span>
          </h2>
          <div class="text-center py-12">
            <div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-gray-100 mb-4">
              <i class="fas fa-calendar-times text-4xl text-gray-400"></i>
            </div>
            <p class="text-gray-700 font-semibold text-lg">No showtimes available</p>
            <p class="text-sm text-gray-500 mt-2 max-w-md mx-auto">This performance has no scheduled showtimes. Please add showtimes to enable seat map viewing.</p>
          </div>
        </section>
      `;
    }

    return `
      <section id="showtimes-section" class="bg-white rounded-xl shadow-md border border-gray-100 p-6 lg:p-8 hover:shadow-lg transition-shadow duration-200" aria-labelledby="showtimes-heading">
        <h2 id="showtimes-heading" class="text-lg sm:text-xl font-bold text-gray-900 mb-6 flex items-center gap-2 pb-3 border-b border-gray-200">
          <i class="fas fa-calendar text-indigo-600" aria-hidden="true"></i>
          <span>Showtimes</span>
          <span class="ml-auto text-sm font-normal text-gray-500" aria-label="${showtimes.length} showtimes available">${showtimes.length} ${showtimes.length === 1 ? "showtime" : "showtimes"}</span>
        </h2>

        <div id="showtimes-list" role="list" class="grid grid-cols-1 gap-3" aria-label="Available showtimes">
          ${showtimes.map((st, index) => {
            const showtimeId = st.id ?? st.showtimeId ?? `showtime-${index}`;
            const date = dayjs(st.dateTime || st.datetime).format("MMM D, YYYY");
            const time = dayjs(st.dateTime || st.datetime).format("h:mm A");
            const dayOfWeek = dayjs(st.dateTime || st.datetime).format("dddd");

            const totalSeats = st.totalSeats ?? this._currentPerformance?.capacityPerShowtime ?? this.calculateTotalSeatsFromSeatMap() ?? 0;
            const stats = this._bookingsLoaded ? calculateBookingStatistics(
              buildSeatStatusMap(this._bookingsData, this._currentPerformance?.seatMap, showtimeId), totalSeats,
            ) : null;
            const bookedSeats = stats?.bookedSeats ?? st.bookedSeats ?? 0;
            const availableSeats = stats?.availableSeats ?? st.availableSeats ?? totalSeats;
            const occupancyPercentage = stats?.occupancyPercentage ?? (totalSeats > 0
              ? Math.round(((totalSeats - availableSeats) / totalSeats) * 100) : 0);

            const isSelected = hasShowtimeId(this._selectedShowtimeId) && String(this._selectedShowtimeId) === String(showtimeId);
            const selectedClass = isSelected
              ? "border-indigo-500 bg-gradient-to-r from-indigo-50 to-purple-50 shadow-md"
              : "border-gray-200 hover:border-indigo-300 hover:shadow-md";

            const occupancyColor = occupancyPercentage > 80
              ? "text-red-600 bg-red-50"
              : occupancyPercentage > 50
                ? "text-amber-600 bg-amber-50"
                : "text-green-600 bg-green-50";

            return `
              <button
                role="listitem"
                class="showtime-item w-full text-left bg-white border-2 ${selectedClass} rounded-xl p-4 lg:p-5 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 group"
                data-showtime-id="${escapeHtml(showtimeId)}"
                data-showtime-index="${index}"
                aria-label="Select showtime for ${date} at ${time}, ${availableSeats} of ${totalSeats} seats available, ${occupancyPercentage}% occupancy"
                aria-pressed="${isSelected}"
                tabindex="0"
              >
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                  <div class="flex items-center gap-3">
                    <div class="flex-shrink-0 w-12 h-12 rounded-lg bg-indigo-100 flex items-center justify-center ${isSelected ? "bg-indigo-200" : "group-hover:bg-indigo-200"} transition-colors">
                      <i class="fas fa-calendar-day text-indigo-600 text-lg"></i>
                    </div>
                    <div>
                      <div class="font-bold text-gray-900 text-base sm:text-lg">
                        ${date}
                      </div>
                      <div class="text-sm text-gray-600 flex items-center gap-2 mt-0.5">
                        <i class="fas fa-clock text-gray-400"></i>
                        <span>${time}</span>
                        <span class="text-gray-400">•</span>
                        <span>${dayOfWeek}</span>
                      </div>
                    </div>
                  </div>
                  <div data-showtime-selection class="flex items-center gap-2 px-3 py-1.5 bg-indigo-100 text-indigo-700 rounded-full text-sm font-semibold ${isSelected ? "" : "hidden"}">
                    <i class="fas fa-check-circle" aria-hidden="true"></i>
                    <span>Selected</span>
                  </div>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs sm:text-sm">
                  <div class="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg">
                    <i class="fas fa-chair text-gray-500"></i>
                    <div>
                      <div class="text-gray-500 text-xs">Total</div>
                      <div class="font-bold text-gray-900">${totalSeats}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 px-3 py-2 bg-green-50 rounded-lg">
                    <i class="fas fa-check-circle text-green-600"></i>
                    <div>
                      <div class="text-gray-500 text-xs">Available</div>
                      <div class="font-bold text-green-700">${bookedSeats !== null ? availableSeats : "<i class=\"fas fa-spinner fa-spin text-xs\"></i>"}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg">
                    <i class="fas fa-ticket-alt text-gray-600"></i>
                    <div>
                      <div class="text-gray-500 text-xs">Booked</div>
                      <div class="font-bold text-gray-900">${bookedSeats !== null ? bookedSeats : "<i class=\"fas fa-spinner fa-spin text-xs\"></i>"}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 px-3 py-2 ${occupancyColor} rounded-lg">
                    <i class="fas fa-chart-pie"></i>
                    <div>
                      <div class="text-xs opacity-75">Occupancy</div>
                      <div class="font-bold">${bookedSeats !== null ? occupancyPercentage + "%" : "<i class=\"fas fa-spinner fa-spin text-xs\"></i>"}</div>
                    </div>
                  </div>
                </div>
              </button>
            `;
          }).join("")}
        </div>

        <div class="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <div class="flex items-start gap-2">
            <i class="fas fa-info-circle text-blue-600 mt-0.5"></i>
            <p class="text-sm text-blue-800">
              <span class="font-semibold">Tip:</span> Click on a showtime or press Enter/Space to view its seat map and booking details below.
            </p>
          </div>
        </div>
      </section>
    `;
  },

  calculateStatistics(seatDetails) {
    const total = Object.keys(seatDetails).length;

    let available = 0;
    let booked = 0;
    let reserved = 0;
    let blocked = 0;
    let revenue = 0;

    Object.entries(seatDetails).forEach(([seatId, detail]) => {
      const status = detail.status || "available";

      if (status === "available") {
        available++;
      } else if (status === "booked") {
        booked++;
        if (detail.seatTicket) {
          const price = parseFloat(detail.seatTicket.price) || 0;
          revenue += price;
        }
      } else if (status === "reserved") {
        reserved++;
      } else if (status === "blocked") {
        blocked++;
      }
    });

    const occupancyPercentage = total > 0
      ? Math.round(((booked + reserved + blocked) / total) * 100)
      : 0;

    const sectionBreakdown = this.calculateSectionBreakdown(seatDetails);

    return {
      total,
      available,
      booked,
      reserved,
      blocked,
      occupancyPercentage,
      revenue,
      sectionBreakdown
    };
  },

  calculateSectionBreakdown(seatDetails) {
    const sections = {};

    if (!seatDetails || Object.keys(seatDetails).length === 0) {
      return sections;
    }

    Object.entries(seatDetails).forEach(([seatId, detail]) => {
      const sectionName = detail.section || "Main";
      const status = detail.status || "available";

      if (!sections[sectionName]) {
        sections[sectionName] = {
          total: 0,
          available: 0,
          booked: 0,
          reserved: 0,
          blocked: 0,
          revenue: 0
        };
      }

      sections[sectionName].total++;

      if (status === "available") {
        sections[sectionName].available++;
      } else if (status === "booked") {
        sections[sectionName].booked++;
        if (detail.seatTicket) {
          const price = parseFloat(detail.seatTicket.price) || 0;
          sections[sectionName].revenue += price;
        }
      } else if (status === "reserved") {
        sections[sectionName].reserved++;
      } else if (status === "blocked") {
        sections[sectionName].blocked++;
      }
    });

    return sections;
  },

  renderStatisticsPanel(statistics, showSectionBreakdown = false) {
    const occupancyColor = statistics.occupancyPercentage > 80
      ? "text-red-600 bg-red-50 border-red-200"
      : statistics.occupancyPercentage > 50
        ? "text-amber-600 bg-amber-50 border-amber-200"
        : "text-green-600 bg-green-50 border-green-200";

    const sectionBreakdownHtml = showSectionBreakdown && Object.keys(statistics.sectionBreakdown).length > 1
      ? this.renderSectionBreakdown(statistics.sectionBreakdown)
      : "";

    return `
      <div id="statistics-panel" class="bg-white rounded-xl p-5 border border-gray-200 shadow-sm" role="region" aria-label="Seat availability statistics">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-3 flex-1">
            <div class="flex items-center gap-3 px-4 py-3 bg-gray-50 rounded-lg" role="group" aria-label="Total seats: ${statistics.total}">
              <div class="flex-shrink-0 w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center">
                <i class="fas fa-chair text-gray-600" aria-hidden="true"></i>
              </div>
              <div>
                <div class="text-xs text-gray-500 font-medium">Total</div>
                <div class="text-lg font-bold text-gray-900">${statistics.total}</div>
              </div>
            </div>
            <div class="flex items-center gap-3 px-4 py-3 bg-green-50 rounded-lg" role="group" aria-label="Available seats: ${statistics.available}">
              <div class="flex-shrink-0 w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
                <i class="fas fa-check-circle text-green-600" aria-hidden="true"></i>
              </div>
              <div>
                <div class="text-xs text-gray-500 font-medium">Available</div>
                <div class="text-lg font-bold text-green-700">${statistics.available}</div>
              </div>
            </div>
            <div class="flex items-center gap-3 px-4 py-3 bg-gray-50 rounded-lg" role="group" aria-label="Booked seats: ${statistics.booked}">
              <div class="flex-shrink-0 w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center">
                <i class="fas fa-ticket-alt text-gray-700" aria-hidden="true"></i>
              </div>
              <div>
                <div class="text-xs text-gray-500 font-medium">Booked</div>
                <div class="text-lg font-bold text-gray-900">${statistics.booked}</div>
              </div>
            </div>
            <div class="flex items-center gap-3 px-4 py-3 bg-amber-50 rounded-lg" role="group" aria-label="Reserved seats: ${statistics.reserved}">
              <div class="flex-shrink-0 w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center">
                <i class="fas fa-clock text-amber-600" aria-hidden="true"></i>
              </div>
              <div>
                <div class="text-xs text-gray-500 font-medium">Reserved</div>
                <div class="text-lg font-bold text-amber-700">${statistics.reserved}</div>
              </div>
            </div>
            <div class="flex items-center gap-3 px-4 py-3 bg-red-50 rounded-lg" role="group" aria-label="Blocked seats: ${statistics.blocked}">
              <div class="flex-shrink-0 w-10 h-10 rounded-lg bg-red-100 flex items-center justify-center">
                <i class="fas fa-ban text-red-600" aria-hidden="true"></i>
              </div>
              <div>
                <div class="text-xs text-gray-500 font-medium">Blocked</div>
                <div class="text-lg font-bold text-red-700">${statistics.blocked}</div>
              </div>
            </div>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="flex items-center gap-3 px-5 py-3 ${occupancyColor} rounded-xl shadow-sm border-2" role="group" aria-label="Occupancy rate: ${statistics.occupancyPercentage} percent">
            <i class="fas fa-chart-pie text-2xl" aria-hidden="true"></i>
            <div>
              <div class="text-xs font-medium opacity-75">Occupancy Rate</div>
              <div class="text-2xl font-bold">${statistics.occupancyPercentage}%</div>
            </div>
          </div>
          <div class="flex items-center gap-3 px-5 py-3 bg-indigo-50 rounded-xl shadow-sm border-2 border-indigo-200 text-indigo-600" role="group" aria-label="Total revenue: $${statistics.revenue.toFixed(2)}">
            <i class="fas fa-dollar-sign text-2xl" aria-hidden="true"></i>
            <div>
              <div class="text-xs font-medium opacity-75">Total Revenue</div>
              <div class="text-2xl font-bold">$${statistics.revenue.toFixed(2)}</div>
            </div>
          </div>
        </div>
        ${sectionBreakdownHtml}
      </div>
    `;
  },

  renderSectionBreakdown(sectionBreakdown) {
    const sections = Object.entries(sectionBreakdown);

    if (sections.length <= 1) {
      return "";
    }

    return `
      <div class="mt-4 pt-4 border-t border-gray-200">
        <h3 class="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
          <i class="fas fa-layer-group text-indigo-600" aria-hidden="true"></i>
          <span>Section Breakdown</span>
        </h3>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          ${sections.map(([sectionName, stats]) => {
            const occupancy = stats.total > 0
              ? Math.round(((stats.booked + stats.reserved) / stats.total) * 100)
              : 0;

            return `
              <div class="bg-gray-50 rounded-lg p-4 border border-gray-200">
                <div class="font-semibold text-gray-900 mb-2 flex items-center justify-between">
                  <span>${sectionName}</span>
                  <span class="text-xs font-normal text-gray-500">${occupancy}%</span>
                </div>
                <div class="grid grid-cols-2 gap-2 text-xs">
                  <div class="flex justify-between">
                    <span class="text-gray-600">Total:</span>
                    <span class="font-semibold text-gray-900">${stats.total}</span>
                  </div>
                  <div class="flex justify-between">
                    <span class="text-gray-600">Available:</span>
                    <span class="font-semibold text-green-700">${stats.available}</span>
                  </div>
                  <div class="flex justify-between">
                    <span class="text-gray-600">Booked:</span>
                    <span class="font-semibold text-gray-900">${stats.booked}</span>
                  </div>
                  <div class="flex justify-between">
                    <span class="text-gray-600">Reserved:</span>
                    <span class="font-semibold text-amber-700">${stats.reserved}</span>
                  </div>
                  <div class="flex justify-between">
                    <span class="text-gray-600">Blocked:</span>
                    <span class="font-semibold text-red-700">${stats.blocked}</span>
                  </div>
                  <div class="flex justify-between">
                    <span class="text-gray-600">Revenue:</span>
                    <span class="font-semibold text-indigo-700">$${stats.revenue.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  },

  renderSeatMapViewer() {
    return `
      <section id="seat-map-section" class="bg-white rounded-xl shadow-md border border-gray-100 p-6 lg:p-8 hover:shadow-lg transition-shadow duration-200" aria-labelledby="seat-map-heading">
        <h2 id="seat-map-heading" class="text-lg sm:text-xl font-bold text-gray-900 mb-6 flex items-center gap-2 pb-3 border-b border-gray-200">
          <i class="fas fa-chair text-indigo-600" aria-hidden="true"></i>
          <span>Seat Map</span>
        </h2>

        <div id="seat-map-content" role="region" aria-live="polite" aria-label="Seat map visualization">
          <div class="text-center py-16">
            <div class="inline-flex items-center justify-center w-24 h-24 rounded-full bg-gradient-to-br from-indigo-50 to-purple-50 mb-6">
              <i class="fas fa-hand-pointer text-5xl text-indigo-400"></i>
            </div>
            <p class="text-gray-700 font-semibold text-lg mb-2">Select a Showtime</p>
            <p class="text-sm text-gray-500 max-w-md mx-auto">
              Choose a showtime from the list above to view the interactive seat map with real-time booking status.
            </p>
          </div>
        </div>
      </section>
    `;
  },

  renderError(message, isInvalidId = false) {
    return `
      <div class="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 flex items-center justify-center p-4">
        <div class="bg-white rounded-2xl shadow-2xl p-8 sm:p-12 max-w-lg text-center border border-gray-200">
          <div class="inline-flex items-center justify-center w-24 h-24 rounded-full ${isInvalidId ? "bg-red-100" : "bg-yellow-100"} mb-6">
            <i class="fas ${isInvalidId ? "fa-exclamation-circle" : "fa-exclamation-triangle"} text-5xl ${isInvalidId ? "text-red-500" : "text-yellow-500"}"></i>
          </div>
          <h1 class="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
            ${isInvalidId ? "Performance Not Found" : "Something Went Wrong"}
          </h1>
          <p class="text-gray-600 text-base mb-8 leading-relaxed">${message}</p>
          <div class="flex flex-col sm:flex-row gap-3 justify-center">
            ${!isInvalidId ? `
              <button
                id="retry-performance-load"
                class="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-all duration-200 font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 shadow-md hover:shadow-lg"
              >
                <i class="fas fa-redo mr-2"></i>
                Try Again
              </button>
            ` : ""}
            <button
              id="back-to-performances-error"
              class="px-6 py-3 ${isInvalidId ? "bg-indigo-600 hover:bg-indigo-700" : "bg-gray-600 hover:bg-gray-700"} text-white rounded-lg transition-all duration-200 font-semibold focus:outline-none focus:ring-2 focus:ring-${isInvalidId ? "indigo" : "gray"}-500 focus:ring-offset-2 shadow-md hover:shadow-lg"
            >
              <i class="fas fa-arrow-left mr-2"></i>
              Back to Performances
            </button>
          </div>
        </div>
      </div>
    `;
  },
};
