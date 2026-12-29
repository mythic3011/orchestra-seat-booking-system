import { FormComponents } from "@components/FormComponents.js";
import { bookingService } from "@services/index.js";
import {
  STATUS_CONFIGS,
} from "@utils/status.js";
import { escapeHtml, formatCurrency } from "@utils/utils.js";

export const bookingFilterMethods = {
  renderStats() {
    const stats = this.calculateStats();
    return `
      <div id="bookingsStats" class="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
        ${stats.map((stat) => FormComponents.statCard(stat)).join("")}
      </div>
    `;
  },

  calculateStats() {
    const stats = bookingService.groupByStatus(this.bookings);
    const revenue = bookingService.calculateTotalSpent(stats.confirmed);

    return [
      {
        title: "Total",
        value: this.bookings.length,
        icon: "fa-clipboard-list",
        color: "indigo",
      },
      {
        title: "Confirmed",
        value: stats.confirmed.length,
        icon: "fa-check-circle",
        color: "green",
      },
      {
        title: "Pending",
        value: stats.pending.length,
        icon: "fa-clock",
        color: "yellow",
      },
      {
        title: "Cancelled",
        value: stats.cancelled.length,
        icon: "fa-times-circle",
        color: "red",
      },
      {
        title: "Revenue",
        value: formatCurrency(revenue),
        icon: "fa-dollar-sign",
        color: "purple",
      },
    ];
  },

  renderFilters() {
    return `
      <div class="bg-white rounded-lg shadow-md border border-gray-200 p-6 mb-6">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-900">
            <i class="fas fa-filter text-indigo-600 mr-2"></i>Filters
          </h3>
          <button id="clearFilters" class="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors">
            <i class="fas fa-times mr-2"></i>Clear All
          </button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          ${this.renderSearchFilter()}
          ${this.renderStatusFilter()}
          ${this.renderPerformanceFilter()}
          ${this.renderSortFilter()}
        </div>
        <label class="mt-4 inline-flex items-center gap-2 text-sm text-gray-700">
          <input id="openReviewFilter" type="checkbox"> Seat or payment review needed
        </label>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          ${this.renderDateRangeFilter()}
          ${this.renderAmountRangeFilter()}
        </div>
      </div>
    `;
  },

  renderSearchFilter() {
    return `
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">
          <i class="fas fa-search mr-1"></i>Search
        </label>
        <input
          type="text"
          id="searchBookings"
          placeholder="Booking Reference, user, performance..."
          class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
        />
      </div>
    `;
  },

  renderStatusFilter() {
    return `
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">
          <i class="fas fa-info-circle mr-1"></i>Status
        </label>
        <select id="statusFilter" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
          <option value="all">All Status</option>
          ${Object.entries(STATUS_CONFIGS.booking)
        .map(
          ([key, config]) =>
            `<option value="${key}">${config.text}</option>`
        )
        .join("")}
        </select>
      </div>
    `;
  },

  renderPerformanceFilter() {
    return `
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">
          <i class="fas fa-music mr-1"></i>Performance
        </label>
        <select id="performanceFilter" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
          <option value="all">All Performances</option>
          ${this.performances
        .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.title)}</option>`)
        .join("")}
        </select>
      </div>
    `;
  },

  renderSortFilter() {
    return `
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">
          <i class="fas fa-sort mr-1"></i>Sort By
        </label>
        <select id="sortFilter" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
          <option value="date-desc">Date (Newest First)</option>
          <option value="date-asc">Date (Oldest First)</option>
          <option value="amount-desc">Amount (High to Low)</option>
          <option value="amount-asc">Amount (Low to High)</option>
          <option value="status">Status</option>
        </select>
      </div>
    `;
  },

  renderDateRangeFilter() {
    return `
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">
          <i class="fas fa-calendar mr-1"></i>Date Range
        </label>
        <div class="flex gap-2">
          <input type="date" id="dateFrom" class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500" placeholder="From" />
          <input type="date" id="dateTo" class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500" placeholder="To" />
        </div>
      </div>
    `;
  },

  renderAmountRangeFilter() {
    return `
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">
          <i class="fas fa-dollar-sign mr-1"></i>Amount Range (HKD)
        </label>
        <div class="flex gap-2">
          <input type="number" id="amountFrom" min="0" placeholder="Min" class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500" />
          <input type="number" id="amountTo" min="0" placeholder="Max" class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500" />
        </div>
      </div>
    `;
  },
};
