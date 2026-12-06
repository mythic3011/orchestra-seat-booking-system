import { escapeHtml } from "@utils/utils.js";

export const detailsChromeMethods = {
  renderTabNavigation() {
    return `
      <div class="border-b border-gray-200" role="tablist" aria-label="Performance information tabs">
        <nav class="-mb-px flex space-x-8">
          <button
            id="tab-details"
            class="performance-tab active whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
            role="tab"
            aria-selected="true"
            aria-controls="panel-details"
            tabindex="0"
            data-tab="details"
          >
            <i class="fas fa-info-circle mr-2"></i>
            Details
          </button>
          <button
            id="tab-seat-map"
            class="performance-tab whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
            role="tab"
            aria-selected="false"
            aria-controls="panel-seat-map"
            tabindex="-1"
            data-tab="seat-map"
          >
            <i class="fas fa-chair mr-2"></i>
            Seat Map
          </button>
        </nav>
      </div>
    `;
  },

  renderDetailsTab(performance, venue, showtimes, ticketTypes) {
    const showtimesHtml = this.renderShowtimesSection(showtimes);
    const ticketTypesHtml = this.renderTicketTypesSection(ticketTypes);

    return `
      <div
        id="panel-details"
        class="tab-panel active"
        role="tabpanel"
        aria-labelledby="tab-details"
        tabindex="0"
      >
        <div class="space-y-6">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 class="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                <i class="fas fa-info-circle text-blue-600"></i>
                Basic Information
              </h3>
              <div class="bg-gray-50 rounded-lg p-4 space-y-2 text-sm">
                <div><span class="font-medium">Composer:</span> ${escapeHtml(performance.composer || "N/A")}</div>
                <div><span class="font-medium">Genre:</span> ${escapeHtml(performance.genre || "N/A")}</div>
                <div><span class="font-medium">Duration:</span> ${escapeHtml(performance.duration || "N/A")} minutes</div>
                <div><span class="font-medium">Venue:</span> ${escapeHtml(venue?.name || venue || "N/A")}</div>
              </div>
            </div>

            <div>
              <h3 class="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                <i class="fas fa-align-left text-purple-600"></i>
                Description
              </h3>
              <div class="bg-gray-50 rounded-lg p-4 text-sm">
                ${escapeHtml(performance.description || "No description available")}
              </div>
            </div>
          </div>

          ${showtimesHtml}
          ${ticketTypesHtml}
        </div>
      </div>
    `;
  },

  renderSeatMapTab() {
    return `
      <div
        id="panel-seat-map"
        class="tab-panel hidden"
        role="tabpanel"
        aria-labelledby="tab-seat-map"
        tabindex="0"
      >
        <div id="seat-map-content">
          <div class="text-center py-8 text-gray-500">
            <p class="text-sm">Click on a showtime to view the seat map</p>
          </div>
        </div>
      </div>
    `;
  },

  renderLoadingState() {
    return `
      <div class="text-center py-8 text-gray-500">
        <i class="fas fa-spinner fa-spin text-4xl mb-4"></i>
        <p>Loading booking data...</p>
      </div>
    `;
  },

  renderErrorState(errorMessage) {
    return `
      <div class="text-center py-8">
        <i class="fas fa-exclamation-triangle text-4xl text-red-500 mb-4"></i>
        <p class="text-gray-700 font-medium mb-2">Failed to load booking data</p>
        <p class="text-sm text-gray-500 mb-4">${escapeHtml(errorMessage || "An error occurred while fetching booking information.")}</p>
        <button
          id="retry-booking-load"
          class="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
        >
          <i class="fas fa-redo mr-2"></i>
          Retry
        </button>
      </div>
    `;
  },

};
