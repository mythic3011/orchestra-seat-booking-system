import dayjs from "dayjs";
import { bookingService } from "@services/bookingService.js";

export const detailsBookingMethods = {
  renderShowtimeSelector() {
    const showtimes = this._currentShowtimes;

    if (!showtimes || showtimes.length === 0) {
      return `
        <div class="text-center py-8">
          <i class="fas fa-calendar-times text-4xl text-gray-400 mb-4"></i>
          <p class="text-gray-600 font-medium">No showtimes available</p>
          <p class="text-sm text-gray-500 mt-2">This performance has no scheduled showtimes.</p>
        </div>
      `;
    }

    return `
      <div class="showtime-selector mb-6">
        <h3 class="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
          <i class="fas fa-calendar text-indigo-600"></i>
          Select a Showtime
        </h3>
        <div class="space-y-2">
          ${showtimes.map((st, index) => {
            const showtimeId = st.id || st.showtimeId || `showtime-${index}`;
            const date = dayjs(st.dateTime || st.datetime).format("MMM D, YYYY");
            const time = dayjs(st.dateTime || st.datetime).format("h:mm A");

            // Calculate total seats from seat map configuration
            const totalSeats = this.calculateTotalSeatsFromSeatMap();

            // Calculate booked seats from booking data for this showtime
            const bookedSeats = this.calculateBookedSeatsForShowtime(showtimeId);
            const blockedSeats = this.calculateBlockedSeatsForShowtime(showtimeId);
            const availableSeats = Math.max(0, totalSeats - bookedSeats - blockedSeats);
            const occupancyPercentage = totalSeats > 0 ? Math.round(((bookedSeats + blockedSeats) / totalSeats) * 100) : 0;

            const isSelected = this._selectedShowtimeId === showtimeId;
            const selectedClass = isSelected ? "border-indigo-500 bg-indigo-50" : "border-gray-200 hover:border-indigo-300";
            const occupancyColor = occupancyPercentage > 80 ? "text-red-600" : occupancyPercentage > 50 ? "text-yellow-600" : "text-green-600";

            return `
              <button
                class="showtime-item w-full text-left bg-white border-2 ${selectedClass} rounded-lg p-4 transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                data-showtime-id="${showtimeId}"
                data-showtime-index="${index}"
              >
                <div class="flex items-center justify-between mb-2">
                  <div class="font-medium text-gray-900">
                    <i class="fas fa-calendar-day mr-2 text-indigo-600"></i>
                    ${date} at ${time}
                  </div>
                  ${isSelected ? "<i class=\"fas fa-check-circle text-indigo-600\"></i>" : ""}
                </div>
                <div class="flex items-center gap-4 text-xs text-gray-600">
                  <div>
                    <i class="fas fa-chair mr-1"></i>
                    Total: <span class="font-medium">${totalSeats}</span>
                  </div>
                  <div>
                    <i class="fas fa-check-circle mr-1 text-green-600"></i>
                    Available: <span class="font-medium">${availableSeats}</span>
                  </div>
                  <div>
                    <i class="fas fa-ticket-alt mr-1 text-gray-700"></i>
                    Booked: <span class="font-medium">${bookedSeats}</span>
                  </div>
                  <div class="${occupancyColor}">
                    <i class="fas fa-chart-pie mr-1"></i>
                    Occupancy: <span class="font-semibold">${occupancyPercentage}%</span>
                  </div>
                </div>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;
  },

  calculateTotalSeatsFromSeatMap() {
    const performance = this._currentPerformance;

    if (!performance || !performance.seatMap) {
      return 0;
    }

    const seatMap = performance.seatMap;

    // Check if using sections layout
    if (seatMap.sections && Array.isArray(seatMap.sections)) {
      let total = 0;
      seatMap.sections.forEach(section => {
        const rows = section.rows || 0;
        const seatsPerRow = section.seatsPerRow || 0;
        total += rows * seatsPerRow;
      });
      return total;
    }

    // Simple layout
    const rows = seatMap.rows || 0;
    const seatsPerRow = seatMap.seats || 0;
    return rows * seatsPerRow;
  },

  calculateBookedSeatsForShowtime(showtimeId) {
    if (!this._bookingsData || !Array.isArray(this._bookingsData)) {
      return 0;
    }

    // Filter bookings for this showtime
    const showtimeBookings = this._bookingsData.filter(booking => {
      const bookingShowtimeId = booking.showtimeId || booking.showtime?.id;
      return String(bookingShowtimeId) === String(showtimeId);
    });

    // Count total booked seats
    let bookedCount = 0;
    showtimeBookings.forEach(booking => {
      if (booking.seatTickets && Array.isArray(booking.seatTickets)) {
        bookedCount += booking.seatTickets.length;
      }
    });

    return bookedCount;
  },

  calculateBlockedSeatsForShowtime(showtimeId) {
    if (!this._currentPerformance?.seatMap?.blockedSeats) {
      return 0;
    }

    const blockedSeats = this._currentPerformance.seatMap.blockedSeats[showtimeId];
    return Array.isArray(blockedSeats) ? blockedSeats.length : 0;
  },

  async loadBookingData() {
    if (this._bookingsLoading) {
      return; // Already loading
    }

    const performance = this._currentPerformance;
    if (!performance || !performance.id) {
      this.renderSeatMapError("Invalid performance data");
      return;
    }

    // Check cache first
    const cacheKey = `bookings-${performance.id}`;
    const cachedData = this._bookingsCache.get(cacheKey);

    if (cachedData && Date.now() - cachedData.timestamp < this._cacheTTL) {
      // Use cached data
      this._bookingsData = cachedData.data;
      this._bookingsLoaded = true;
      this.renderSeatMapContent();
      return;
    }

    if (this._bookingsLoaded && this._bookingsData) {
      // Data already loaded, just render the showtime selector
      this.renderSeatMapContent();
      return;
    }

    // Set loading state
    this._bookingsLoading = true;
    this._bookingsError = null;

    // Create abort controller for cleanup
    // eslint-disable-next-line no-undef
    const controller = new window.AbortController();
    this._abortController = controller;

    // Update UI to show loading
    const contentContainer = document.getElementById("seat-map-content");
    if (contentContainer) {
      contentContainer.innerHTML = this.renderLoadingState();
    }

    try {
      // Fetch booking data with retry logic
      const bookings = await bookingService.fetchBookingsByPerformance(performance.id);

      // Check if request was aborted
      if (controller.signal.aborted || this._abortController !== controller) {
        return;
      }

      // Store booking data
      this._bookingsData = bookings;
      this._bookingsLoaded = true;
      this._bookingsLoading = false;

      // Cache the booking data with timestamp
      this._bookingsCache.set(cacheKey, {
        data: bookings,
        timestamp: Date.now(),
      });

      // Render the showtime selector and initial state
      this.renderSeatMapContent();

    } catch (error) {
      // Check if request was aborted
      if (controller.signal.aborted || this._abortController !== controller) {
        return;
      }

      // eslint-disable-next-line no-console
      console.error("Failed to load booking data:", error);
      this._bookingsError = error.message || "Failed to load booking data";
      this._bookingsLoading = false;

      // Render error state
      this.renderSeatMapError(this._bookingsError);
    }
  },

  renderSeatMapContent() {
    const contentContainer = document.getElementById("seat-map-content");
    if (!contentContainer) {return;}

    // Render showtime selector
    const showtimeSelector = this.renderShowtimeSelector();

    // Render seat map viewer placeholder
    const seatMapPlaceholder = `
      <div id="seat-map-viewer-container">
        ${this._selectedShowtimeId
          ? this.renderSeatMapForShowtime(this._selectedShowtimeId)
          : `<div class="text-center py-8 text-gray-500">
              <i class="fas fa-hand-pointer text-4xl mb-4"></i>
              <p>Select a showtime above to view the seat map</p>
            </div>`
        }
      </div>
    `;

    contentContainer.innerHTML = showtimeSelector + seatMapPlaceholder;

    // Attach showtime selection handlers
    this.attachShowtimeHandlers(contentContainer);
  },

  renderSeatMapError(errorMessage) {
    const contentContainer = document.getElementById("seat-map-content");
    if (!contentContainer) {return;}

    contentContainer.innerHTML = this.renderErrorState(errorMessage);

    // Attach retry button handler
    const retryButton = document.getElementById("retry-booking-load");
    if (retryButton) {
      retryButton.addEventListener("click", () => {
        // Reset state and retry
        this._bookingsLoaded = false;
        this._bookingsData = null;
        this._bookingsError = null;
        this.loadBookingData();
      });
    }
  },

  renderSeatMapForShowtime(showtimeId) {
    if (!this._bookingsData) {
      return `
        <div class="text-center py-8 text-gray-500">
          <p>No booking data available</p>
        </div>
      `;
    }

    // Filter bookings for the selected showtime
    const showtimeBookings = this._bookingsData.filter(booking => {
      const bookingShowtimeId = booking.showtimeId || booking.showtime?.id;
      return String(bookingShowtimeId) === String(showtimeId);
    });

    // Render the seat map viewer with filtered bookings
    return this.renderSeatMapViewer(showtimeId, showtimeBookings);
  },

  attachShowtimeHandlers(container) {
    if (!container) {return;}

    const showtimeButtons = container.querySelectorAll(".showtime-item");

    showtimeButtons.forEach(button => {
      button.addEventListener("click", (e) => {
        e.preventDefault();
        const showtimeId = button.getAttribute("data-showtime-id");

        // Update selected showtime
        this._selectedShowtimeId = showtimeId;

        // Update UI - highlight selected showtime
        showtimeButtons.forEach(btn => {
          const isSelected = btn.getAttribute("data-showtime-id") === showtimeId;
          btn.classList.toggle("border-indigo-500", isSelected);
          btn.classList.toggle("bg-indigo-50", isSelected);
          btn.classList.toggle("border-gray-200", !isSelected);
          btn.classList.toggle("hover:border-indigo-300", !isSelected);

          // Update check icon
          const existingCheck = btn.querySelector(".fa-check-circle");
          if (isSelected && !existingCheck) {
            const checkIcon = document.createElement("i");
            checkIcon.className = "fas fa-check-circle text-indigo-600";
            btn.querySelector(".flex.items-center.justify-between").appendChild(checkIcon);
          } else if (!isSelected && existingCheck) {
            existingCheck.remove();
          }
        });

        // Render seat map for selected showtime
        const viewerContainer = document.getElementById("seat-map-viewer-container");
        if (viewerContainer) {
          viewerContainer.innerHTML = this.renderSeatMapForShowtime(showtimeId);
        }
      });
    });
  },

  cleanupBookingData() {
    // Abort any pending requests
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }

    // Clear any pending debounce timers
    if (this._hoverDebounceTimer) {
      clearTimeout(this._hoverDebounceTimer);
      this._hoverDebounceTimer = null;
    }

    // Reset state
    this._bookingsData = null;
    this._bookingsLoaded = false;
    this._bookingsLoading = false;
    this._bookingsError = null;
    this._selectedShowtimeId = null;
    this._seatStatusMap = null;

    // Note: We keep the cache intact for potential reuse
    // Cache will naturally expire based on TTL
  },

};
