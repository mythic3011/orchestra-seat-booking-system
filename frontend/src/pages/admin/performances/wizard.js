import {
  admin,
  closeModal,
  getImageDataURL,
} from "@components/index.js";
import { ResponseExtractor, performanceAPI, handleApiError } from "@services/index.js";
import { notify } from "@utils/ui/notification.js";
const { PerformanceWizardHandler, openQuickEdit } = admin;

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

export const performanceWizardMethods = {
  async handleSubmit(e) {
    e.preventDefault();

    const eventCategories = [];
    $(".event-category:checked").each(function () {
      eventCategories.push($(this).val());
    });

    $(".section-price").each(
      function () {
        const showtimeIndex = $(this).data("showtime");
        const sectionIndex = $(this).data("section");
        const ticketType = $(this).data("ticket-type");
        const price = parseFloat($(this).val()) || 0;

        if (
          ticketType &&
          this.showtimes[showtimeIndex]?.pricing?.sections[sectionIndex]
        ) {
          if (
            !this.showtimes[showtimeIndex].pricing.sections[sectionIndex].prices
          ) {
            this.showtimes[showtimeIndex].pricing.sections[
              sectionIndex
            ].prices = {};
          }
          this.showtimes[showtimeIndex].pricing.sections[sectionIndex].prices[
            ticketType
          ] = price;
        }
      }.bind(this)
    );

    const imageUrl = await getImageDataURL("performanceImageInput");

    const performanceData = {
      id: this.currentPerformance?.id || Date.now(),
      title: $("#title").val(),
      composer: $("#composer").val(),
      conductor: $("#conductor").val(),
      orchestra: $("#orchestra").val(),
      description: $("#description").val(),
      imageUrl:
        imageUrl || this.currentPerformance?.imageUrl || DEFAULT_IMAGE_PATH,
      performanceInfo: {
        presenter: $("#presenter").val(),
        eventCategory: eventCategories,
        ageLimit: parseInt($("#ageLimit").val()) || 0,
        website: $("#website").val(),
      },
      ticketingInfo: {
        status: $("#status").val(),
        ticketSaleStart: $("#ticketSaleStart").val(),
        preOrderStartDate: $("#preOrderStartDate").val(),
        earlyBirdEndDate: $("#earlyBirdEndDate").val(),
        additionalInfo: $("#additionalInfo").val(),
      },
      duration: parseInt($("#duration").val()) || 0,
      venueId: $("#venueSelect").val(),
      showtimes: this.showtimes,
      sponsors: $("#sponsors")
        .val()
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s),
    };

    try {
      if (this.currentPerformance) {
        await performanceAPI.update(
          this.currentPerformance.id,
          performanceData
        );
        notify.success("Performance updated successfully!");
      } else {
        await performanceAPI.create(performanceData);
        notify.success("Performance created successfully!");
      }

      closeModal("performanceModal");

      const response = await performanceAPI.getAll();
      this.performances = ResponseExtractor.extract(response, "performances");
      this.displayPerformances(this.performances);
    } catch (error) {
      console.error("Error saving performance:", error);
      handleApiError(
        error,
        `Failed to ${this.currentPerformance ? "update" : "create"} performance`
      );
    }
  },

  async openQuickCreate() {
    const wizard = new PerformanceWizardHandler(
      this.venues,
      async (formData) => {
        await this.createPerformanceFromWizard(formData);
      }
    );

    await wizard.show();
  },

  async createPerformanceFromWizard(formData) {
    try {
      // Ensure venueId is a number
      const venueId = parseInt(formData.venueId);

      if (!venueId || isNaN(venueId)) {
        throw new Error("Valid venue selection is required");
      }

      // Validate showtimes
      if (!formData.showtimes || formData.showtimes.length === 0) {
        throw new Error("At least one showtime is required");
      }

      const venue = this.venues.find(v => v.id === venueId);
      if (!venue) {
        throw new Error("Selected venue not found");
      }

      const venueCapacity = venue.capacity || 200;

      const showtimes = formData.showtimes.map((st) => {
        const dateTimeStr = `${st.date}T${st.time}:00.000Z`;
        return {
          dateTime: dateTimeStr,
          totalSeats: venueCapacity,
          availableSeats: venueCapacity,
        };
      });

      const mainDate = `${formData.showtimes[0].date}T${formData.showtimes[0].time}:00.000Z`;

      const performanceData = {
        title: formData.title,
        composer: formData.composer,
        conductor: formData.conductor,
        description: formData.description,
        duration: parseInt(formData.duration) || 120,
        category: formData.genre || "symphony",
        venueId: venueId,
        status: "upcoming",
        date: mainDate, // Required field for the backend
        showtimes: showtimes,
        pricingSections: [
          {
            section: "Standard",
            basePrice: parseFloat(formData.basePrice),
            tier: "standard",
          },
        ],
      };

      if (formData.vipPrice) {
        performanceData.pricingSections.push({
          section: "VIP",
          basePrice: formData.vipPrice,
          tier: "vip",
        });
      }

      if (formData.premiumPrice) {
        performanceData.pricingSections.push({
          section: "Premium",
          basePrice: formData.premiumPrice,
          tier: "premium",
        });
      }

      if (formData.economyPrice) {
        performanceData.pricingSections.push({
          section: "Economy",
          basePrice: formData.economyPrice,
          tier: "economy",
        });
      }

      delete performanceData.id;

      console.log("Final performanceData being sent to API:", performanceData);

      await performanceAPI.create(performanceData);

      const response = await performanceAPI.getAll();
      this.performances = ResponseExtractor.extract(response, "performances");
      this.displayPerformances(this.performances);

      notify.success("Performance created successfully!");
    } catch (error) {
      console.error("Error creating performance:", error);
      handleApiError(error, "Failed to create performance");
      throw error;
    }
  },

  async quickEdit(id) {
    const performance = this.getPerformanceById(id);
    if (!performance) {return;}

    await openQuickEdit(performance, this.venues, async (updatedData) => {
      await this.updatePerformanceFromWizard(id, updatedData);
    });
  },

  async updatePerformanceFromWizard(id, formData) {
    try {
      await performanceAPI.update(id, formData);

      const response = await performanceAPI.getAll();
      this.performances = ResponseExtractor.extract(response, "performances");
      this.displayPerformances(this.performances);

      notify.success("Performance updated successfully!");
    } catch (error) {
      console.error("Error updating performance:", error);
      handleApiError(error, "Failed to update performance");
      throw error;
    }
  },
};
