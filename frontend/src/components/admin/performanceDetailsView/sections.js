import dayjs from "dayjs";
import { formatBookingTooltip } from "@utils/seatStatusCalculator.js";

export const detailsSectionMethods = {
  attachTabHandlers(container) {
    if (!container) {return;}

    const tabs = container.querySelectorAll(".performance-tab");
    const panels = container.querySelectorAll(".tab-panel");

    const switchTab = (targetTab) => {
      const targetTabName = targetTab.getAttribute("data-tab");
      const targetPanel = container.querySelector(`#panel-${targetTabName}`);

      if (!targetPanel) {return;}

      // Update tab states
      tabs.forEach(tab => {
        const isActive = tab === targetTab;
        tab.classList.toggle("active", isActive);
        tab.setAttribute("aria-selected", isActive ? "true" : "false");
        tab.setAttribute("tabindex", isActive ? "0" : "-1");
      });

      // Update panel states
      panels.forEach(panel => {
        const isActive = panel === targetPanel;
        panel.classList.toggle("active", isActive);
        panel.classList.toggle("hidden", !isActive);
      });

      // Lazy load booking data when seat map tab is activated
      if (targetTabName === "seat-map" && !this._bookingsLoaded && !this._bookingsLoading) {
        this.loadBookingData();
      }

      // Focus the newly active panel for screen readers
      targetPanel.focus();
    };

    // Click handlers
    tabs.forEach(tab => {
      tab.addEventListener("click", (e) => {
        e.preventDefault();
        switchTab(tab);
      });

      // Keyboard handlers
      tab.addEventListener("keydown", (e) => {
        let targetTab = null;

        switch (e.key) {
          case "Enter":
          case " ":
            e.preventDefault();
            switchTab(tab);
            break;
          case "ArrowRight":
            e.preventDefault();
            targetTab = tab.nextElementSibling || tabs[0];
            targetTab.focus();
            break;
          case "ArrowLeft":
            e.preventDefault();
            targetTab = tab.previousElementSibling || tabs[tabs.length - 1];
            targetTab.focus();
            break;
          case "Home":
            e.preventDefault();
            tabs[0].focus();
            break;
          case "End":
            e.preventDefault();
            tabs[tabs.length - 1].focus();
            break;
        }
      });
    });
  },

  attachSeatTooltipHandlers(container) {
    if (!container) {return;}

    // Create tooltip element if it doesn't exist
    let tooltip = document.getElementById("seat-tooltip");
    if (!tooltip) {
      tooltip = document.createElement("div");
      tooltip.id = "seat-tooltip";
      tooltip.className = "seat-tooltip";
      tooltip.style.cssText = `
        position: fixed;
        display: none;
        background: white;
        border: 1px solid #e5e7eb;
        border-radius: 8px;
        padding: 12px;
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
        z-index: 10000;
        pointer-events: none;
        max-width: 250px;
      `;
      document.body.appendChild(tooltip);
    }

    // Find all seat elements in the SVG
    const seatElements = container.querySelectorAll(".seat, .interactive-seat");

    seatElements.forEach(seatElement => {
      // Get seat data
      const seatId = seatElement.getAttribute("data-seat-id");
      const fullId = seatElement.getAttribute("data-full-id");
      const status = seatElement.getAttribute("data-status");

      // Only add tooltips to booked/occupied seats
      if (status === "occupied" || status === "booked" || status === "reserved") {
        // Get seat status from the status map
        const seatStatus = this._seatStatusMap?.get(fullId) || this._seatStatusMap?.get(seatId);

        if (seatStatus && seatStatus.booking) {
          // Add hover handlers with debouncing
          seatElement.addEventListener("mouseenter", (e) => {
            // Clear any existing debounce timer
            if (this._hoverDebounceTimer) {
              clearTimeout(this._hoverDebounceTimer);
            }

            // Debounce the tooltip display
            this._hoverDebounceTimer = setTimeout(() => {
              const tooltipContent = formatBookingTooltip(seatStatus.booking, seatStatus.seatTicket);
              tooltip.innerHTML = tooltipContent;
              tooltip.style.display = "block";

              // Position tooltip near cursor
              this.positionTooltip(tooltip, e);
            }, this._hoverDebounceDelay);
          });

          seatElement.addEventListener("mousemove", (e) => {
            // Only update position if tooltip is visible
            if (tooltip.style.display === "block") {
              this.positionTooltip(tooltip, e);
            }
          });

          seatElement.addEventListener("mouseleave", () => {
            // Clear debounce timer if user leaves before tooltip shows
            if (this._hoverDebounceTimer) {
              clearTimeout(this._hoverDebounceTimer);
              this._hoverDebounceTimer = null;
            }

            tooltip.style.display = "none";
          });
        }
      }
    });
  },

  positionTooltip(tooltip, event) {
    const offset = 15;
    const tooltipRect = tooltip.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let left = event.clientX + offset;
    let top = event.clientY + offset;

    // Adjust if tooltip would go off right edge
    if (left + tooltipRect.width > viewportWidth) {
      left = event.clientX - tooltipRect.width - offset;
    }

    // Adjust if tooltip would go off bottom edge
    if (top + tooltipRect.height > viewportHeight) {
      top = event.clientY - tooltipRect.height - offset;
    }

    // Ensure tooltip doesn't go off left edge
    if (left < 0) {
      left = offset;
    }

    // Ensure tooltip doesn't go off top edge
    if (top < 0) {
      top = offset;
    }

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  },

  cleanupTooltips() {
    // Remove tooltip element when modal closes
    const tooltip = document.getElementById("seat-tooltip");
    if (tooltip) {
      tooltip.remove();
    }

    // Cleanup booking data and abort pending requests
    this.cleanupBookingData();
  },

  /**
   * Clean up expired cache entries to prevent memory leaks
   * This should be called periodically or when memory is a concern
   */
  cleanupExpiredCache() {
    const now = Date.now();
    const keysToDelete = [];

    // Find expired entries
    this._bookingsCache.forEach((value, key) => {
      if (now - value.timestamp >= this._cacheTTL) {
        keysToDelete.push(key);
      }
    });

    // Delete expired entries
    keysToDelete.forEach(key => {
      this._bookingsCache.delete(key);
    });

    return keysToDelete.length; // Return number of entries cleaned
  },

  /**
   * Clear all cached booking data
   * Useful for forcing a refresh or when memory needs to be freed
   */
  clearCache() {
    this._bookingsCache.clear();
  },

  renderShowtimesSection(showtimes) {
    if (!showtimes || showtimes.length === 0) {
      return `
        <div>
          <h3 class="text-sm font-semibold text-gray-700 mb-2">Showtimes</h3>
          <p class="text-sm text-gray-500 italic">No showtimes scheduled</p>
        </div>
      `;
    }

    return `
      <div>
        <h3 class="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
          <i class="fas fa-calendar text-green-600"></i>
          Showtimes (${showtimes.length})
        </h3>
        <div class="space-y-2">
          ${showtimes
        .map((st) => {
          const date = dayjs(st.dateTime || st.datetime).format("MMM D, YYYY");
          const time = dayjs(st.dateTime || st.datetime).format("h:mm A");
          const totalSeats = st.totalSeats || st.capacity || 0;
          const availableSeats = st.availableSeats !== undefined ? st.availableSeats : totalSeats;
          const bookedSeats = totalSeats - availableSeats;
          const availability = totalSeats > 0 ? Math.round((availableSeats / totalSeats) * 100) : 0;

          const availabilityColor = availability > 50 ? "text-green-600" : availability > 20 ? "text-yellow-600" : "text-red-600";
          const availabilityBg = availability > 50 ? "bg-green-100" : availability > 20 ? "bg-yellow-100" : "bg-red-100";

          return `
              <div class="bg-gray-50 rounded p-3 text-sm">
                <div class="flex items-center justify-between mb-2">
                  <div class="font-medium">${date} at ${time}</div>
                  <span class="text-xs px-2 py-1 rounded font-medium ${availabilityBg} ${availabilityColor}">
                    ${availability}% Available
                  </span>
                </div>
                <div class="flex items-center gap-4 text-xs text-gray-600">
                  <div><i class="fas fa-chair mr-1"></i>Total: ${totalSeats}</div>
                  <div><i class="fas fa-check-circle mr-1 text-green-600"></i>Available: ${availableSeats}</div>
                  <div><i class="fas fa-ticket-alt mr-1 text-gray-500"></i>Booked: ${bookedSeats}</div>
                </div>
              </div>
            `;
        })
        .join("")}
        </div>
      </div>
    `;
  },

  getSectionName(ticketType) {
    if (ticketType.section) {return ticketType.section;}
    if (ticketType.name) {return ticketType.name;}

    if (ticketType.tier) {
      const tierLabels = {
        vip: "VIP",
        premium: "Premium",
        standard: "Standard",
        economy: "Economy",
      };
      return tierLabels[ticketType.tier.toLowerCase()] || ticketType.tier;
    }

    return "General Admission";
  },

  renderTierBadge(tier) {
    const tierColors = {
      vip: "bg-yellow-100 text-yellow-800",
      premium: "bg-purple-100 text-purple-800",
      standard: "bg-green-100 text-green-800",
      economy: "bg-blue-100 text-blue-800",
    };

    const tierLabels = {
      vip: "VIP",
      premium: "Premium",
      standard: "Standard",
      economy: "Economy",
    };

    const color = tierColors[tier?.toLowerCase()] || tierColors.standard;
    const label = tierLabels[tier?.toLowerCase()] || tier || "Standard";

    return `<span class="text-xs px-2 py-1 rounded font-medium ${color}">${label}</span>`;
  },

  renderTicketTypesSection(ticketTypes) {
    if (!ticketTypes || ticketTypes.length === 0) {
      return `
        <div>
          <h3 class="text-sm font-semibold text-gray-700 mb-2">Ticket Types</h3>
          <p class="text-sm text-gray-500 italic">No ticket types defined</p>
        </div>
      `;
    }

    return `
      <div>
        <h3 class="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
          <i class="fas fa-ticket-alt text-yellow-600"></i>
          Ticket Types (${ticketTypes.length})
        </h3>
        <div class="space-y-2">
          ${ticketTypes
        .map(
          (tt) => `
            <div class="bg-gray-50 rounded p-3 flex items-center justify-between text-sm">
              <div class="flex items-center gap-2">
                <span class="font-medium">${this.getSectionName(tt)}</span>
                ${tt.tier ? this.renderTierBadge(tt.tier) : ""}
              </div>
              <div class="font-semibold text-gray-900">HKD $${tt.basePrice || tt.price || 0}</div>
            </div>
          `
        )
        .join("")}
        </div>
      </div>
    `;
  },
};
