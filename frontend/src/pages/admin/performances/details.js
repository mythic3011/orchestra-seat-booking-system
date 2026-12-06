import dayjs from "dayjs";
import page from "page";
import Swal from "sweetalert2";
import {
  admin,
} from "@components/index.js";
import { getTierBadge } from "@config/tierConfig.js";
import { ResponseExtractor, performanceAPI, handleApiError, storage } from "@services/index.js";
import { bookingService } from "@services/bookingService.js";
import { getPerformanceImageUrl, getImageFallbackSvg } from "@utils/imageUtils.js";
import {
  SwalColors,
} from "@utils/colors.js";
import { getDisplayLabel } from "@utils/seatIdHelper.js";
import { getStatusBadge } from "@utils/status.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";
const { PerformanceDetails } = admin;

export const performanceDetailMethods = {
  async editPerformance(id) {
    const performance = this.getPerformanceById(id);
    if (performance) {
      await this.quickEdit(id);
    }
  },

  async viewPerformance(id) {
    const performance = this.getPerformanceById(id);
    if (!performance) {
      notify.error("Performance not found");
      return;
    }

    page(`/admin/performances/${id}`);
  },

  generatePerformanceDetailsHTML(performance, venue, showtimes, ticketTypes) {
    return PerformanceDetails.render(
      performance,
      venue,
      showtimes,
      ticketTypes
    );
  },

  renderPerformanceImageSection(performance) {
    const imageUrl = getPerformanceImageUrl(performance.image || performance.imageUrl);

    return imageUrl
      ? `<div class="mb-4">
           <img
             src="${imageUrl}"
             class="w-full h-48 object-cover rounded-lg"
             onerror="this.onerror=null; this.src='${getImageFallbackSvg()}';"
             alt="Performance image"
           />
         </div>`
      : "";
  },

  renderPerformanceInfoGrid(performance, venue) {
    return `
      <div class="grid grid-cols-2 gap-4">
        <div>
          <p class="text-xs text-gray-500 uppercase font-semibold">Composer</p>
          <p class="text-sm text-gray-900">${escapeHtml(performance.composer || "N/A")}</p>
        </div>
        <div>
          <p class="text-xs text-gray-500 uppercase font-semibold">Conductor</p>
          <p class="text-sm text-gray-900">${escapeHtml(performance.conductor || "N/A")}</p>
        </div>
        <div>
          <p class="text-xs text-gray-500 uppercase font-semibold">Orchestra</p>
          <p class="text-sm text-gray-900">${escapeHtml(performance.orchestra || "N/A")}</p>
        </div>
        <div>
          <p class="text-xs text-gray-500 uppercase font-semibold">Venue</p>
          <p class="text-sm text-gray-900">${escapeHtml(venue)}</p>
        </div>
      </div>
    `;
  },

  renderPerformanceDescription(performance) {
    return performance.description
      ? `<div>
           <p class="text-xs text-gray-500 uppercase font-semibold mb-1">Description</p>
           <p class="text-sm text-gray-700">${escapeHtml(performance.description)}</p>
         </div>`
      : "";
  },

  renderShowtimesSection(showtimes) {
    if (showtimes.length === 0) {
      return "<p class='text-gray-500'>No showtimes scheduled</p>";
    }

    return showtimes
      .map(
        (st) => `
        <div class="py-2 px-3 bg-gray-50 rounded-lg">
          <div class="font-semibold text-gray-900">${this.formatShowtimeDate(
          st,
          "MMM D, YYYY"
        )} ${this.formatShowtimeTime(st)}</div>
          ${st.available !== undefined
            ? `<div class="text-sm text-gray-600">${st.available} seats available</div>`
            : ""
          }
        </div>
      `
      )
      .join("");
  },

  renderTicketTypesSection(ticketTypes) {
    if (ticketTypes.length === 0) {
      return "<p class='text-gray-500'>No pricing information</p>";
    }

    return ticketTypes.map((tt) => this.renderTicketTypeCard(tt)).join("");
  },

  renderTicketTypeCard(tt) {
    const tierBadge = tt.tier
      ? `<span class="ml-2 text-xs px-2 py-0.5 rounded-full ${getTierBadge(
        tt.tier
      )}">${tt.tier.charAt(0).toUpperCase() + tt.tier.slice(1)}</span>`
      : "";

    return `
      <div class="flex justify-between items-center py-2 px-3 bg-gray-50 rounded-lg">
        <div>
          <span class="font-medium text-gray-900">${tt.sectionName || tt.name || tt.section || "Unnamed Section"
      }</span>
          ${tierBadge}
        </div>
        <span class="text-indigo-600 font-semibold">HKD ${tt.basePrice || tt.price || "N/A"
      }</span>
      </div>
    `;
  },

  async duplicatePerformance(id) {
    const performance = this.getPerformanceById(id);
    if (!performance) {return;}

    const result = await Swal.fire({
      title: "Duplicate Performance",
      html: `Create a copy of <strong>"${escapeHtml(performance.title)}"</strong>?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: SwalColors.primary,
      cancelButtonColor: SwalColors.cancel,
      confirmButtonText: "Yes, duplicate it",
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      try {
        const newPerformanceData = {
          ...performance,
          title: `${performance.title} (Copy)`,
          showtimes: performance.showtimes
            ? performance.showtimes.map((st) => {
              const { id, ...stData } = st;
              return stData;
            })
            : [],
        };

        delete newPerformanceData.id;
        delete newPerformanceData.createdAt;
        delete newPerformanceData.updatedAt;

        await performanceAPI.create(newPerformanceData);
        notify.success("Performance duplicated successfully!");

        const response = await performanceAPI.getAll();
        this.performances = ResponseExtractor.extract(response, "performances");
        this.displayPerformances(this.performances);
      } catch (error) {
        console.error("Error duplicating performance:", error);
        handleApiError(error, "Failed to duplicate performance");
      }
    }
  },

  async viewShowtimeDetails(performanceId, showtimeIndex) {
    const performance = this.getPerformanceById(performanceId);
    if (!performance || !performance.showtimes) {return;}

    const showtime = performance.showtimes[showtimeIndex];
    if (!showtime) {return;}

    await Swal.fire({
      title: "<i class=\"fas fa-info-circle text-blue-600 mr-2\"></i>Showtime Details",
      html: this.generateShowtimeDetailsHTML(performance, showtime),
      width: "600px",
      confirmButtonText: "Close",
      confirmButtonColor: SwalColors.primary,
    });
  },

  generateShowtimeDetailsHTML(performance, showtime) {
    const sections =
      showtime.pricingSections || performance.pricingSections || [];
    const venue = this.getVenueDisplay(performance);
    const sectionsHtml = this.renderPricingSectionsDetails(sections);

    return `
      <div class="text-left space-y-4">
        <div class="bg-gradient-to-r from-indigo-50 to-purple-50 rounded-lg p-4">
          <h3 class="font-bold text-lg text-gray-900 mb-1">${escapeHtml(performance.title)
      }</h3>
          <div class="text-sm text-gray-700">${escapeHtml(performance.composer)}</div>
        </div>

        <div class="grid grid-cols-2 gap-4">
          <div>
            <p class="text-xs text-gray-500 uppercase font-semibold mb-1">Date & Time</p>
            <p class="text-sm font-medium text-gray-900">${this.formatShowtimeDate(
        showtime,
        "ddd, MMM D, YYYY"
      )}</p>
            <p class="text-sm text-gray-600">${this.formatShowtimeTime(
        showtime
      )}</p>
          </div>
          <div>
            <p class="text-xs text-gray-500 uppercase font-semibold mb-1">Venue</p>
            <p class="text-sm text-gray-900">${escapeHtml(venue)}</p>
          </div>
        </div>

        ${sections.length > 0
        ? `
          <div>
            <p class="text-xs text-gray-500 uppercase font-semibold mb-2">Pricing Sections</p>
            <div class="space-y-2">${sectionsHtml}</div>
          </div>
        `
        : ""
      }

        <div class="bg-blue-50 border border-blue-200 rounded-lg p-3">
          <p class="text-sm text-blue-800">
            <i class="fas fa-id-badge mr-1"></i>
            Showtime ID: <code class="bg-blue-100 px-2 py-0.5 rounded text-xs font-mono">${showtime.id
      }</code>
          </p>
        </div>
      </div>
    `;
  },

  renderPricingSectionsDetails(sections) {
    return sections
      .map(
        (section) => `
        <div class="flex items-center justify-between py-2 px-3 bg-gray-50 rounded-lg">
          <div class="flex items-center gap-2">
            <span class="font-medium text-gray-900">${section.sectionName || section.name
          }</span>
            ${section.tier
            ? `<span class="text-xs px-2 py-0.5 rounded-full ${getTierBadge(
              section.tier
            )}">${section.tier}</span>`
            : ""
          }
          </div>
          <span class="font-semibold text-indigo-600">HKD ${section.basePrice || section.price
          }</span>
        </div>
      `
      )
      .join("");
  },

  async viewShowtimeBookings(performanceId, showtimeId) {
    const performance = this.performances.find((p) => p.id === performanceId);
    if (!performance) {return;}

    const bookings = storage
      .getItem("bookings", [])
      .filter((b) => b.showtimeId === showtimeId);

    const bookingsHtml =
      bookings.length > 0
        ? bookings
          .map(
            (booking) => `
          <div class="border border-gray-200 rounded-lg p-3 hover:border-indigo-300 transition-colors">
            <div class="flex items-start justify-between mb-2">
              <div class="flex-1">
                <div class="font-semibold text-gray-900">${booking.customerInfo?.name || "Guest"
              }</div>
                <div class="text-xs text-gray-500">${booking.customerInfo?.email || "N/A"
              }</div>
              </div>
              <div class="text-right">
                ${getStatusBadge(booking.status, "booking")}
              </div>
            </div>

            <div class="flex items-center gap-4 text-xs text-gray-600">
              <span class="flex items-center gap-1">
                <i class="fas fa-ticket-alt text-indigo-600"></i>
                ${booking.seats?.length || 0} seat${booking.seats?.length !== 1 ? "s" : ""
              }
              </span>
              <span class="flex items-center gap-1">
                <i class="fas fa-dollar-sign text-green-600"></i>
                HKD ${booking.amount || 0}
              </span>
              <span class="flex items-center gap-1">
                <i class="fas fa-calendar text-gray-600"></i>
                ${dayjs(booking.date).format("MMM D, YYYY")}
              </span>
            </div>

            ${booking.seats?.length > 0
                ? `
              <div class="mt-2 pt-2 border-t border-gray-100">
                <div class="flex flex-wrap gap-1">
                  ${booking.seats
                  .map((seat) => {
                    const seatId =
                      typeof seat === "string"
                        ? seat
                        : seat.fullId || seat.seatId || seat;
                    return `<span class="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded text-xs font-mono">${getDisplayLabel(
                      seatId
                    )}</span>`;
                  })
                  .join("")}
                </div>
              </div>
            `
                : ""
              }
          </div>
        `
          )
          .join("")
        : "<div class=\"text-center py-8 text-gray-500\"><i class=\"fas fa-inbox text-3xl mb-2\"></i><p>No bookings for this showtime yet</p></div>";

    const totalRevenue = bookings
      .filter((b) => b.status !== "cancelled")
      .reduce((sum, b) => sum + (b.amount || 0), 0);
    const totalSeatsBooked = bookings
      .filter((b) => b.status !== "cancelled")
      .reduce((sum, b) => sum + (b.seats?.length || 0), 0);

    await Swal.fire({
      title: "<i class=\"fas fa-ticket-alt text-green-600 mr-2\"></i>Showtime Bookings",
      html: `
        <div class="text-left">
          <div class="bg-gray-50 rounded-lg p-4 mb-4">
            <h3 class="font-semibold text-gray-900 mb-2">${escapeHtml(performance.title)}</h3>
            <div class="grid grid-cols-3 gap-3 text-center">
              <div>
                <div class="text-2xl font-bold text-indigo-600">${bookings.length}</div>
                <div class="text-xs text-gray-500">Total Bookings</div>
              </div>
              <div>
                <div class="text-2xl font-bold text-green-600">${totalSeatsBooked}</div>
                <div class="text-xs text-gray-500">Seats Booked</div>
              </div>
              <div>
                <div class="text-2xl font-bold text-purple-600">$${totalRevenue}</div>
                <div class="text-xs text-gray-500">Revenue</div>
              </div>
            </div>
          </div>

          <div class="space-y-2 max-h-96 overflow-y-auto pr-2">
            ${bookingsHtml}
          </div>
        </div>
      `,
      width: "700px",
      confirmButtonText: "Close",
      confirmButtonColor: SwalColors.primary,
    });
  },

  async deletePerformance(id) {
    const performance = this.performances.find((p) => p.id === id);
    if (!performance) {return;}

    const allBookings = await bookingService.getAll();
    const performanceBookings = allBookings.filter(b => b.performanceId === id);
    const bookingCount = performanceBookings.length;

    const result = await Swal.fire({
      title: "Delete Performance?",
      html: `
        <div class="text-left space-y-4">
          <p class="text-gray-700">Are you sure you want to delete <strong>"${escapeHtml(performance.title)}"</strong>?</p>
          ${bookingCount > 0 ? `
            <div class="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <p class="text-yellow-800 font-semibold mb-2">
                <i class="fas fa-ticket-alt mr-2"></i>Performance has ${bookingCount} booking${bookingCount > 1 ? 's' : ''}
              </p>
              <p class="text-sm text-yellow-700">
                All bookings for this performance will be permanently deleted.
              </p>
            </div>
          ` : ''}
          <div class="bg-red-50 border border-red-200 rounded-lg p-4">
            <p class="text-red-800 font-semibold mb-2">
              <i class="fas fa-exclamation-triangle mr-2"></i>Warning
            </p>
            <ul class="text-sm text-red-700 space-y-1">
              <li>• This action cannot be undone</li>
              <li>• Performance will be permanently deleted</li>
              ${bookingCount > 0 ? `<li>• ${bookingCount} booking${bookingCount > 1 ? 's' : ''} will be permanently deleted</li>` : ''}
            </ul>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: SwalColors.dangerDark,
      cancelButtonColor: SwalColors.cancel,
      confirmButtonText: "Yes, delete it",
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      try {
        await performanceAPI.delete(id);
        notify.success("Performance deleted successfully!");

        const response = await performanceAPI.getAll();
        this.performances = ResponseExtractor.extract(response, "performances");
        this.displayPerformances(this.performances);
      } catch (error) {
        console.error("Error deleting performance:", error);
        handleApiError(error, "Failed to delete performance");
      }
    }
  },
};
