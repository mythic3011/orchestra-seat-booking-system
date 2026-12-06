import dayjs from "dayjs";
import { ResponseExtractor, venueAPI } from "@services/index.js";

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

export const performanceHelperMethods = {
  getVenueDisplay(performance) {
    return (
      performance.venueName ||
      performance.venue ||
      performance.location ||
      "N/A"
    );
  },

  getShowtimeDateTime(showtime) {
    return showtime.dateTime || showtime.datetime;
  },

  formatShowtimeDate(showtime, format = "MMM D, YYYY") {
    return dayjs(this.getShowtimeDateTime(showtime)).format(format);
  },

  formatShowtimeTime(showtime, format = "h:mm A") {
    return dayjs(this.getShowtimeDateTime(showtime)).format(format);
  },

  getSeatLayout(showtime) {
    if (showtime.seatLayout) {
      return showtime.seatLayout;
    }
    if (showtime.venueId && this.venues.length > 0) {
      const venue = this.venues.find((v) => v.id === showtime.venueId);
      if (venue?.layout?.sections?.[0]) {
        return {
          rows: venue.layout.sections[0].rows || DEFAULT_SEAT_LAYOUT.rows,
          seatsPerRow:
            venue.layout.sections[0].seatsPerRow ||
            DEFAULT_SEAT_LAYOUT.seatsPerRow,
        };
      }
    }
    return DEFAULT_SEAT_LAYOUT;
  },

  getPerformanceById(id) {
    return this.performances.find((p) => p.id === id);
  },

  async getVenueById(id) {
    if (this.venues.length > 0) {
      return this.venues.find((v) => v.id === id);
    }
    try {
      const response = await venueAPI.getById(id);
      return ResponseExtractor.extractSingle(response, "venue");
    } catch (error) {
      console.error("Failed to fetch venue:", error);
      return null;
    }
  },
};
