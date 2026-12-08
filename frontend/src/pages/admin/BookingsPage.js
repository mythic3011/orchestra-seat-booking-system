import dayjs from "dayjs";
import Swal from "sweetalert2";

import { createEmptyState } from "@components/EmptyState.js";
import { FormComponents } from "@components/FormComponents.js";
import { SeatMap } from "@components/booking/SeatMap.js";
import { createTable } from "@components/Table.js";
import { ticketTypeService, bookingService, performanceService, userAPI, handleApiError, bookingAPI } from "@services/index.js";
import { updateSeatSelectionAppearance } from "@utils/booking/seatUtils.js";
import { attachSeatTooltipListeners } from "@utils/booking/seatTooltip.js";
import { SwalColors } from "@utils/colors.js";
import { ResponseExtractor } from "@services/responseExtractor.js";
import { summarizeSeatTickets } from "@utils/booking/ticketSummary.js";
import { escapeCsvCell } from "@utils/reports/csvUtils.js";
import { getDisplayLabel, parseFullId } from "@utils/seatIdHelper.js";
import {
  getStatusBadge,
  getStatusConfig,
  STATUS_CONFIGS,
} from "@utils/status.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml, formatCurrency } from "@utils/utils.js";
import { bookingFilterMethods } from "./bookings/filters.js";
import { bookingTableMethods } from "./bookings/table.js";
import { bookingDetailMethods } from "./bookings/details.js";
import { bookingWorkflowMethods } from "./bookings/workflows.js";

const SEAT_GRID_CONFIG = {
  rows: ["A", "B", "C", "D", "E", "F", "G", "H"],
  seatsPerRow: 15,
};

export default {
  title: "Manage Bookings | Admin",
  bookings: [],
  performances: [],
  users: [],
  ticketTypes: [],
  filteredBookings: [],
  currentFilter: "all",

  async render() {
    this.bookings = [];
    this.performances = [];
    this.users = [];
    this.ticketTypes = ticketTypeService.getAll();
    this.filteredBookings = [];

    return `
      <main class="container mx-auto px-4 py-8 max-w-7xl">
        ${FormComponents.pageHeader({
      title: "Manage Bookings",
      subtitle: "View and manage all customer bookings",
      icon: "fa-clipboard-list",
      actions: [
        FormComponents.button({
          id: "exportBookings",
          text: "Export",
          icon: "fa-download",
          color: "green",
        }),
      ],
    })}

        ${this.renderStats()}
        ${this.renderFilters()}

        <div id="bookingsTable"></div>
      </main>
    `;
  },
  ...bookingFilterMethods,
  async afterRender() {
    await this.loadBookings();
    this.attachEventListeners();
  },
  ...bookingTableMethods,
  ...bookingDetailMethods,
  ...bookingWorkflowMethods,
};
