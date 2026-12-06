import page from "page";
import { bookingService } from "@services/bookingService.js";
import { performanceAPI } from "@services/index.js";
import { ROUTES } from "@config/routes.js";
import { escapeHtml } from "@utils/utils.js";

export const showtimeBookingMethods = {
  async handleDeletePerformance() {
    const performance = this._currentPerformance;
    if (!performance) {
      console.error("No performance data available");
      return;
    }

    const Swal = (await import("sweetalert2")).default;
    const { bookingService } = await import("@services/bookingService.js");

    const allBookings = await bookingService.getAll();
    const performanceBookings = allBookings.filter(b => b.performanceId === performance.id);
    const bookingCount = performanceBookings.length;

    const result = await Swal.fire({
      title: "Delete Performance?",
      html: `
        <div class="text-left space-y-3">
          <p class="text-gray-700">Are you sure you want to delete this performance?</p>
          <div class="bg-gray-50 border border-gray-200 rounded-lg p-4 mb-3">
            <p class="font-semibold text-gray-900 mb-1">${escapeHtml(performance.title)}</p>
            <p class="text-sm text-gray-600">${escapeHtml(performance.composer)}</p>
          </div>
          ${bookingCount > 0 ? `
            <div class="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <p class="text-yellow-800 font-semibold mb-2">
                <i class="fas fa-ticket-alt mr-2"></i>Performance has ${bookingCount} booking${bookingCount > 1 ? "s" : ""}
              </p>
              <p class="text-sm text-yellow-700">
                All bookings for this performance will be permanently deleted.
              </p>
            </div>
          ` : ""}
          <div class="bg-red-50 border border-red-200 rounded-lg p-4">
            <p class="text-red-800 font-semibold mb-2">
              <i class="fas fa-exclamation-triangle mr-2"></i>Warning
            </p>
            <ul class="text-sm text-red-700 space-y-1">
              <li>• This action cannot be undone</li>
              <li>• Performance will be permanently deleted</li>
              ${bookingCount > 0 ? `<li>• ${bookingCount} booking${bookingCount > 1 ? "s" : ""} will be permanently deleted</li>` : ""}
            </ul>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, Delete",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#6b7280",
      customClass: {
        popup: "rounded-xl shadow-2xl",
        confirmButton: "rounded-lg px-6 py-3 font-semibold",
        cancelButton: "rounded-lg px-6 py-3 font-semibold"
      }
    });

    if (result.isConfirmed) {
      try {
        await performanceAPI.delete(performance.id);

        await Swal.fire({
          title: "Deleted!",
          text: "Performance has been deleted successfully.",
          icon: "success",
          confirmButtonText: "OK",
          confirmButtonColor: "#10b981",
          customClass: {
            popup: "rounded-xl shadow-2xl",
            confirmButton: "rounded-lg px-6 py-3 font-semibold"
          }
        });

        page(ROUTES.ADMIN.PERFORMANCES);
      } catch (error) {
        console.error("Failed to delete performance:", error);

        await Swal.fire({
          title: "Error",
          text: error.message || "Failed to delete performance. Please try again.",
          icon: "error",
          confirmButtonText: "OK",
          confirmButtonColor: "#ef4444",
          customClass: {
            popup: "rounded-xl shadow-2xl",
            confirmButton: "rounded-lg px-6 py-3 font-semibold"
          }
        });
      }
    }
  },

  attachErrorHandlers() {
    // Attach error back button handler
    const errorBackButton = document.getElementById("back-to-performances-error");
    if (errorBackButton) {
      errorBackButton.addEventListener("click", () => {
        page(ROUTES.ADMIN.PERFORMANCES);
      });
    }

    // Attach retry button handler
    const retryButton = document.getElementById("retry-performance-load");
    if (retryButton) {
      retryButton.addEventListener("click", async () => {
        const container = document.getElementById("performance-details-container");
        if (container) {
          container.innerHTML = this.renderLoadingPage();
        }

        // Get performance ID from URL
        const pathParts = window.location.pathname.split("/");
        const id = pathParts[pathParts.length - 1];

        try {
          const response = await performanceAPI.getById(id);
          const performance = response.data?.performance || response.performance || response;

          if (!performance || !performance.id) {
            throw new Error("Invalid performance data received");
          }

          this._currentPerformance = performance;
          this._currentVenue = performance.venue;
          this._currentShowtimes = performance.showtimes || [];
          this._currentTicketTypes = performance.pricingSections || performance.ticketTypes || [];

          if (container) {
            container.innerHTML = this.renderPageContent();
            this.attachEventHandlers();
            await this.loadBookingData();
          }
        } catch (error) {
          console.error("Retry failed:", error);
          const isNotFound = error.response?.status === 404;
          if (container) {
            container.innerHTML = this.renderError(
              isNotFound
                ? "Performance not found. The performance may have been deleted or the ID is invalid."
                : "Failed to load performance details. Please try again.",
              isNotFound
            );
            this.attachErrorHandlers();
          }
        }
      });
    }
  },

  attachShowtimeHandlers() {
    const showtimeButtons = document.querySelectorAll(".showtime-item");

    showtimeButtons.forEach(button => {
      // Click handler
      button.addEventListener("click", (e) => {
        e.preventDefault();
        this.selectShowtime(button, showtimeButtons);
      });

      // Keyboard navigation handler
      button.addEventListener("keydown", (e) => {
        const currentIndex = parseInt(button.getAttribute("data-showtime-index"));

        switch(e.key) {
          case "Enter":
          case " ": // Space key
            e.preventDefault();
            this.selectShowtime(button, showtimeButtons);
            break;

          case "ArrowDown":
          case "Down":
            e.preventDefault();
            this.focusNextShowtime(currentIndex, showtimeButtons, 1);
            break;

          case "ArrowUp":
          case "Up":
            e.preventDefault();
            this.focusNextShowtime(currentIndex, showtimeButtons, -1);
            break;

          case "Home":
            e.preventDefault();
            showtimeButtons[0]?.focus();
            break;

          case "End":
            e.preventDefault();
            showtimeButtons[showtimeButtons.length - 1]?.focus();
            break;
        }
      });
    });
  },

  selectShowtime(button, allButtons) {
    const showtimeId = button.getAttribute("data-showtime-id");
    const showtimeDate = button.querySelector(".font-bold.text-gray-900")?.textContent || "selected showtime";

    // Update selected showtime
    this._selectedShowtimeId = showtimeId;

    // Update UI - highlight selected showtime
    allButtons.forEach(btn => {
      const isSelected = btn.getAttribute("data-showtime-id") === showtimeId;
      btn.classList.toggle("border-indigo-500", isSelected);
      btn.classList.toggle("bg-gradient-to-r", isSelected);
      btn.classList.toggle("from-indigo-50", isSelected);
      btn.classList.toggle("to-purple-50", isSelected);
      btn.classList.toggle("shadow-md", isSelected);
      btn.classList.toggle("border-gray-200", !isSelected);
      btn.classList.toggle("hover:border-indigo-300", !isSelected);
      btn.classList.toggle("hover:shadow-md", !isSelected);

      // Update aria-pressed attribute
      btn.setAttribute("aria-pressed", isSelected);

      // Update check icon
      const existingCheck = btn.querySelector(".fa-check-circle");
      if (isSelected && !existingCheck) {
        const checkIcon = document.createElement("i");
        checkIcon.className = "fas fa-check-circle text-indigo-600";
        checkIcon.setAttribute("aria-hidden", "true");
        btn.querySelector(".flex.items-center.justify-between")?.appendChild(checkIcon);
      } else if (!isSelected && existingCheck) {
        existingCheck.remove();
      }
    });

    const toolbar = document.getElementById("edit-mode-toolbar");
    toolbar?.classList.remove("hidden", "lg:hidden");
    toolbar?.classList.add("lg:block");
    document.getElementById("main-content")?.classList.add("lg:pr-80");

    this.announceToScreenReader(`Showtime ${showtimeDate} selected. Loading seat map.`);

    this.renderSeatMapForShowtime(showtimeId);
  },

  focusNextShowtime(currentIndex, buttons, direction) {
    const nextIndex = currentIndex + direction;

    if (nextIndex >= 0 && nextIndex < buttons.length) {
      buttons[nextIndex]?.focus();
    }
  },

  announceToScreenReader(message) {
    const announcer = document.getElementById("sr-announcements");
    if (announcer) {
      announcer.textContent = "";
      setTimeout(() => {
        announcer.textContent = message;
      }, 100);
    }
  },

  updateShowtimeStats() {
    const showtimeItems = document.querySelectorAll(".showtime-item");

    showtimeItems.forEach((item) => {
      const showtimeId = item.getAttribute("data-showtime-id");
      const showtimeIndex = parseInt(item.getAttribute("data-showtime-index"));
      const showtime = this._currentShowtimes[showtimeIndex];

      if (!showtime) {return;}

      const totalSeats = showtime.totalSeats ?? this._currentPerformance?.capacityPerShowtime ?? this.calculateTotalSeatsFromSeatMap() ?? 0;
      const bookedSeats = this.calculateBookedSeatsForShowtime(showtimeId);
      const blockedSeats = this.calculateBlockedSeatsForShowtime(showtimeId);
      const availableSeats = Math.max(0, totalSeats - bookedSeats - blockedSeats);
      const occupancyPercentage = totalSeats > 0 ? Math.round(((bookedSeats + blockedSeats) / totalSeats) * 100) : 0;

      const statsContainer = item.querySelector(".grid.grid-cols-2");
      if (statsContainer) {
        const availableDiv = statsContainer.children[1]?.querySelector("div:last-child");
        const bookedDiv = statsContainer.children[2]?.querySelector("div:last-child");
        const occupancyDiv = statsContainer.children[3]?.querySelector("div:last-child");

        if (availableDiv) {availableDiv.innerHTML = `<div class="font-bold text-green-700">${availableSeats}</div>`;}
        if (bookedDiv) {bookedDiv.innerHTML = `<div class="font-bold text-gray-900">${bookedSeats}</div>`;}
        if (occupancyDiv) {occupancyDiv.innerHTML = `<div class="font-bold">${occupancyPercentage}%</div>`;}

        const occupancyColor = occupancyPercentage > 80
          ? "text-red-600 bg-red-50"
          : occupancyPercentage > 50
            ? "text-amber-600 bg-amber-50"
            : "text-green-600 bg-green-50";

        const occupancyCard = statsContainer.children[3];
        if (occupancyCard) {
          occupancyCard.className = `flex items-center gap-2 px-3 py-2 ${occupancyColor} rounded-lg`;
        }
      }
    });
  },

  calculateTotalSeatsFromSeatMap() {
    const performance = this._currentPerformance;

    if (!performance || !performance.seatMap) {
      return 0;
    }

    const seatMap = performance.seatMap;

    if (seatMap.sections && Array.isArray(seatMap.sections)) {
      let total = 0;
      seatMap.sections.forEach(section => {
        const rows = section.rows || 0;
        const seatsPerRow = section.seatsPerRow || 0;
        total += rows * seatsPerRow;
      });
      return total;
    }

    const rows = seatMap.rows || 0;
    const seatsPerRow = seatMap.seats || 0;
    return rows * seatsPerRow;
  },

  calculateBookedSeatsForShowtime(showtimeId) {
    if (!this._bookingsData || !Array.isArray(this._bookingsData)) {
      return 0;
    }

    const showtimeBookings = this._bookingsData.filter(booking => {
      const bookingShowtimeId = booking.showtimeId || booking.showtime?.id;
      return String(bookingShowtimeId) === String(showtimeId);
    });

    let bookedCount = 0;
    showtimeBookings.forEach(booking => {
      if (booking.seatTickets && Array.isArray(booking.seatTickets)) {
        bookedCount += booking.seatTickets.length;
      }
    });

    return bookedCount;
  },

  calculateBlockedSeatsForShowtime(showtimeId) {
    const performance = this._currentPerformance;
    if (!performance?.seatMap?.blockedSeats || !showtimeId) {
      return 0;
    }

    const blockedSeatsMap = performance.seatMap.blockedSeats;
    const blockedSeatsForShowtime = blockedSeatsMap[showtimeId];

    if (!blockedSeatsForShowtime || !Array.isArray(blockedSeatsForShowtime)) {
      return 0;
    }

    return blockedSeatsForShowtime.length;
  },

  async loadBookingData(retryCount = 0, maxRetries = 3) {
    if (this._bookingsLoading) {
      return;
    }

    const performance = this._currentPerformance;
    if (!performance || !performance.id) {
      this.renderSeatMapError("Invalid performance data");
      return;
    }

    const cacheKey = `bookings-${performance.id}`;
    const cachedData = this._bookingsCache.get(cacheKey);

    if (cachedData && Date.now() - cachedData.timestamp < this._cacheTTL) {
      this._bookingsData = cachedData.data;
      this._bookingsLoaded = true;
      return;
    }

    if (this._bookingsLoaded && this._bookingsData) {
      return;
    }

    this._bookingsLoading = true;
    this._bookingsError = null;

    const controller = new window.AbortController();
    this._abortController = controller;

    const contentContainer = document.getElementById("seat-map-content");
    if (contentContainer) {
      contentContainer.innerHTML = this.renderLoadingState();
    }

    try {
      const bookings = await bookingService.fetchBookingsByPerformance(performance.id, {
        maxRetries: maxRetries,
        retryDelay: 1000
      });

      if (controller.signal.aborted || this._abortController !== controller) {
        return;
      }

      this._bookingsData = bookings;
      this._bookingsLoaded = true;
      this._bookingsLoading = false;

      this._bookingsCache.set(cacheKey, {
        data: bookings,
        timestamp: Date.now(),
      });

      this.updateShowtimeStats();

      if (contentContainer && !this._selectedShowtimeId) {
        contentContainer.innerHTML = `
          <div class="text-center py-16">
            <div class="inline-flex items-center justify-center w-24 h-24 rounded-full bg-gradient-to-br from-indigo-50 to-purple-50 mb-6">
              <i class="fas fa-hand-pointer text-5xl text-indigo-400"></i>
            </div>
            <p class="text-gray-700 font-semibold text-lg mb-2">Select a Showtime</p>
            <p class="text-sm text-gray-500 max-w-md mx-auto">
              Choose a showtime from the list above to view the interactive seat map with real-time booking status.
            </p>
          </div>
        `;
      }

    } catch (error) {
      if (controller.signal.aborted || this._abortController !== controller) {
        return;
      }

      console.error("Failed to load booking data:", error);

      // Implement retry logic with exponential backoff
      if (retryCount < maxRetries) {
        const delay = Math.pow(2, retryCount) * 1000; // Exponential backoff: 1s, 2s, 4s
        console.log(`Retrying booking data load in ${delay}ms (attempt ${retryCount + 1}/${maxRetries})...`);

        this._bookingsLoading = false;

        // Show retry message in UI
        if (contentContainer) {
          contentContainer.innerHTML = `
            <div class="text-center py-8 text-gray-500">
              <i class="fas fa-spinner fa-spin text-4xl mb-4"></i>
              <p>Loading booking data...</p>
              <p class="text-sm mt-2">Retry attempt ${retryCount + 1} of ${maxRetries}</p>
            </div>
          `;
        }

        await new Promise(resolve => setTimeout(resolve, delay));

        // Check if aborted during delay
        if (controller.signal.aborted || this._abortController !== controller) {
          return;
        }

        return this.loadBookingData(retryCount + 1, maxRetries);
      }

      // All retries exhausted
      this._bookingsError = error.message || "Failed to load booking data";
      this._bookingsLoading = false;

      this.renderSeatMapError(this._bookingsError);
    }
  },
};
