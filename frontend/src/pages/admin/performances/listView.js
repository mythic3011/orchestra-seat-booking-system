import dayjs from "dayjs";
import {
  admin,
} from "@components/index.js";
import { getPerformanceImageUrl, getImageFallbackSvg } from "@utils/imageUtils.js";
import { getStatusBadge } from "@utils/status.js";
import { escapeHtml } from "@utils/utils.js";
const { ShowtimeAvailabilityBadge } = admin;

export const performanceListMethods = {
  displayPerformances(data) {
    const $tbody = $("#performancesTable");
    $tbody.empty();

    $("#resultCount").text(data.length);

    if (!data || data.length === 0) {
      $tbody.append(this.renderEmptyPerformancesRow());
      return;
    }

    data.forEach((perf) => {
      $tbody.append(this.renderPerformanceRow(perf));
    });

    window.PerformancesPage = this;
  },

  renderEmptyPerformancesRow() {
    return `
      <tr>
        <td colspan="8" class="px-6 py-8 text-center text-gray-500">
            No performances found. Click "Add Performance" to create one.
          </td>
        </tr>
    `;
  },

  renderPerformanceRow(perf) {
    const statusBadge = getStatusBadge(
      perf.ticketingInfo?.status || "upcoming",
      "performance"
    );
    const imageHtml = this.renderPerformanceImage(perf);
    const venue = this.getVenueDisplay(perf);
    const showtimes = perf.showtimes || [];
    const showtimeCount = showtimes.length;
    const dateDisplay = this.renderDateDisplay(perf, showtimes);

    const availabilityDisplay =
      ShowtimeAvailabilityBadge.renderCompact(showtimes);

    return `
      <tr class="hover:bg-gray-50 transition-colors">
          <td class="px-6 py-4">${imageHtml}</td>
          <td class="px-6 py-4">
            <a href="/admin/performances/${encodeURIComponent(perf.id)}" data-link class="text-sm font-medium text-gray-900 hover:text-indigo-600 transition-colors cursor-pointer">${escapeHtml(perf.title)}</a>
            <div class="text-xs text-gray-500">${escapeHtml(perf.orchestra || "N/A")}</div>
          </td>
        <td class="px-6 py-4">
          <div class="text-sm text-gray-900">${escapeHtml(venue)}</div>
        </td>
        <td class="px-6 py-4">${dateDisplay}</td>
        <td class="px-6 py-4">${availabilityDisplay}</td>
          <td class="px-6 py-4">${statusBadge}</td>
          <td class="px-6 py-4 relative overflow-visible">
          <div class="flex items-center gap-2">
            ${this.renderPerformanceActions(perf, showtimeCount)}
            </div>
          </td>
        </tr>
    `;
  },

  renderPerformanceImage(perf) {
    const imageUrl = getPerformanceImageUrl(perf.image || perf.imageUrl);

    return imageUrl
      ? `<img
          src="${imageUrl}"
          class="h-16 w-16 object-cover rounded"
          onerror="this.onerror=null; this.src='${getImageFallbackSvg()}';"
          alt="Performance image"
        />`
      : "<div class=\"h-16 w-16 bg-gray-200 rounded flex items-center justify-center\"><i class=\"fas fa-image text-gray-400\"></i></div>";
  },

  renderDateDisplay(perf, showtimes) {
    const showtimeCount = showtimes.length;

    if (showtimeCount > 0) {
      const firstShowtime = dayjs(this.getShowtimeDateTime(showtimes[0]));

      if (showtimeCount === 1) {
        return `
          <div class="text-sm font-medium text-gray-900">${firstShowtime.format(
          "MMM D, YYYY"
        )}</div>
          <div class="text-xs text-gray-500">${firstShowtime.format(
          "h:mm A"
        )}</div>
        `;
      }

      const lastShowtime = dayjs(
        this.getShowtimeDateTime(showtimes[showtimeCount - 1])
      );
      return `
        <div class="flex items-center gap-2 mb-1">
          <span class="text-sm font-medium text-gray-900">${firstShowtime.format(
        "MMM D"
      )}</span>
          <i class="fas fa-arrow-right text-xs text-gray-400"></i>
          <span class="text-sm font-medium text-gray-900">${lastShowtime.format(
        "MMM D, YYYY"
      )}</span>
        </div>
        <div class="inline-flex items-center gap-1.5 px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-full text-xs font-semibold">
          <i class="fas fa-calendar-day"></i>
          <span>${showtimeCount} Showtimes</span>
        </div>
      `;
    }

    if (perf.date) {
      return `
        <div class="text-sm text-gray-900">${dayjs(perf.date).format(
        "MMM D, YYYY"
      )}</div>
        <div class="text-xs text-gray-500">No showtimes set</div>
      `;
    }

    return "<div class=\"text-sm text-gray-500\">N/A</div>";
  },

  renderPerformanceActions(perf, showtimeCount) {
    return `
      <div class="relative inline-block group">
        <button
          class="action-dropdown-btn inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg transition-all text-sm font-medium shadow-sm hover:shadow group-hover:border-indigo-300"
          data-perf-id="${perf.id}"
        >
          <span>Actions</span>
          <i class="fas fa-chevron-down text-xs transition-transform group-hover:rotate-180"></i>
        </button>
        <div class="action-dropdown-menu hidden w-64 bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden z-[9999]">
          <div class="py-1">
            <div class="px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wide border-b border-gray-100 bg-gray-50">
              Quick Actions
            </div>
            <button
              class="action-view-btn w-full text-left px-4 py-2.5 text-sm hover:bg-indigo-50 flex items-center gap-3 transition-colors group/item"
              data-perf-id="${perf.id}"
            >
              <div class="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center group-hover/item:bg-blue-200 transition-colors">
                <i class="fas fa-eye text-blue-600 text-sm"></i>
              </div>
              <div class="flex-1">
                <div class="font-medium text-gray-900">View Details</div>
                <div class="text-xs text-gray-500">Quick overview</div>
              </div>
            </button>
            <button
              class="action-edit-btn w-full text-left px-4 py-2.5 text-sm hover:bg-indigo-50 flex items-center gap-3 transition-colors group/item"
              data-perf-id="${perf.id}"
            >
              <div class="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center group-hover/item:bg-indigo-200 transition-colors">
                <i class="fas fa-edit text-indigo-600 text-sm"></i>
              </div>
              <div class="flex-1">
                <div class="font-medium text-gray-900">Quick Edit</div>
                <div class="text-xs text-gray-500">Fast wizard</div>
              </div>
            </button>

            <div class="px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wide border-t border-b border-gray-100 bg-gray-50 mt-1">
              More Options
            </div>
            <button
              class="action-duplicate-btn w-full text-left px-4 py-2.5 text-sm hover:bg-purple-50 flex items-center gap-3 transition-colors group/item"
              data-perf-id="${perf.id}"
            >
              <div class="w-8 h-8 rounded-lg bg-purple-100 flex items-center justify-center group-hover/item:bg-purple-200 transition-colors">
                <i class="fas fa-copy text-purple-600 text-sm"></i>
              </div>
              <div class="flex-1">
                <div class="font-medium text-gray-900">Duplicate</div>
                <div class="text-xs text-gray-500">Clone performance</div>
              </div>
            </button>

            <div class="border-t border-gray-200 mt-1"></div>
            <button
              class="action-delete-btn w-full text-left px-4 py-2.5 text-sm hover:bg-red-50 flex items-center gap-3 transition-colors group/item"
              data-perf-id="${perf.id}"
            >
              <div class="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center group-hover/item:bg-red-200 transition-colors">
                <i class="fas fa-trash text-red-600 text-sm"></i>
              </div>
              <div class="flex-1">
                <div class="font-medium text-red-600">Delete</div>
                <div class="text-xs text-red-500">Permanent action</div>
              </div>
            </button>
          </div>
        </div>
      </div>
    `;
  },

  setupEventListeners() {
    $(document).off("click", ".action-dropdown-btn");
    $(document).off("click", ".action-view-btn");
    $(document).off("click", ".action-edit-btn");
    $(document).off("click", ".action-duplicate-btn");
    $(document).off("click", ".action-delete-btn");
    $("#addPerformanceBtn").off("click");

    $(document).on("click", ".action-dropdown-btn", (e) => {
      e.stopPropagation();
      const $btn = $(e.currentTarget);
      const $dropdown = $btn.next(".action-dropdown-menu");
      const rect = $btn[0].getBoundingClientRect();

      $(".action-dropdown-menu").not($dropdown).addClass("hidden");

      $dropdown.css({
        position: "fixed",
        top: `${rect.bottom + 4}px`,
        right: `${window.innerWidth - rect.right}px`
      }).toggleClass("hidden");

      if (!$dropdown.hasClass("hidden")) {
        const closeDropdown = (e) => {
          const $target = $(e.target);
          const isInsideDropdown = $target.closest(".action-dropdown-menu").length > 0;
          const isActionButton = $target.closest("[class*=\"action-\"]").length > 0;
          const isInsideGroup = $target.closest(".group").length > 0;

          if (!isInsideDropdown && !isActionButton && !isInsideGroup) {
            $dropdown.addClass("hidden");
            $(document).off("click", closeDropdown);
            $(document).off("scroll", closeOnScroll);
          }
        };

        const closeOnScroll = () => {
          $dropdown.addClass("hidden");
          $(document).off("click", closeDropdown);
          $(document).off("scroll", closeOnScroll);
        };

        setTimeout(() => {
          $(document).on("click", closeDropdown);
          $(document).on("scroll", closeOnScroll);
        }, 0);
      }
    });

    $(document).on("click", ".action-view-btn", (e) => {
      e.stopPropagation();
      const perfId = $(e.currentTarget).data("perf-id");
      $(".action-dropdown-menu").addClass("hidden");
      this.viewPerformance(perfId);
    });

    $(document).on("click", ".action-edit-btn", (e) => {
      e.stopPropagation();
      const perfId = $(e.currentTarget).data("perf-id");
      $(".action-dropdown-menu").addClass("hidden");
      this.editPerformance(perfId);
    });

    $(document).on("click", ".action-duplicate-btn", (e) => {
      e.stopPropagation();
      const perfId = $(e.currentTarget).data("perf-id");
      $(".action-dropdown-menu").addClass("hidden");
      this.duplicatePerformance(perfId);
    });

    $(document).on("click", ".action-delete-btn", (e) => {
      e.stopPropagation();
      const perfId = $(e.currentTarget).data("perf-id");
      $(".action-dropdown-menu").addClass("hidden");
      this.deletePerformance(perfId);
    });

    $("#addPerformanceBtn").on("click", () => this.openQuickCreate());
  },













};
