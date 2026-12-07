import $ from "jquery";
import dayjs from "dayjs";
import { escapeHtml } from "@utils/utils.js";
import {
  BookingProgress,
  BookingSummaryCard,
} from "@components/booking/index.js";
import { FormComponents } from "@components/FormComponents.js";
import { SeatMap } from "@components/SeatMap.js";
import { ROUTES } from "@config/routes.js";
import { performanceService } from "@services/performanceService.js";
import { storage } from "@services/storageService.js";
import { ticketTypeService } from "@services/ticketTypeService.js";
import { ZonePricing } from "@utils/booking/zonePricing.js";
import { generateFullId, getDisplayLabel, displayedSeatNumber, shouldOmitSeatIndex } from "@utils/seatIdHelper.js";
import { normalizeOccupiedSeatIds } from "@utils/seatStatusCalculator.js";
import { placeBookingButtonLabel } from "@utils/booking/bookingStatusCopy.js";

import { clearBookingError } from "./errorView.js";
import { beginBookingRender, invalidateBookingPage } from "./lifecycle.js";

export const bookingStepMethods = {
  resetState() {
    clearBookingError(this);
    invalidateBookingPage(this);
    this.performanceData = null;
    this.selectedSeats = [];
    this.seatTicketTypes = {};
    this.bookingStep = 1;
    this.selectedShowtimeId = null;
    this._zoom = { scale: 1, tx: 0, ty: 0 };
  },

  renderProgressSteps() {
    return BookingProgress.render(this.bookingStep);
  },

  async renderBookingForm() {
    const task = beginBookingRender(this);
    if (!task.isCurrent()) {return;}
    clearBookingError(this);
    const $root = $(task.root);
    const venue = this.performanceData.venue;
    const layout = venue?.layout || { sections: [] };
    let bookedSeats;
    try {
      bookedSeats = await this.getBookedSeats();
    } catch (error) {
      if (!task.isCurrent()) {return;}
      this.cleanupBookingInteractions();
      console.error("Error loading booked seats:", error);
      $root.html(`
        <div class="max-w-2xl mx-auto text-center py-16">
          <div class="bg-amber-50 border border-amber-200 rounded-lg p-8">
            <i class="fas fa-exclamation-triangle text-4xl text-amber-600 mb-4"></i>
            <h2 class="text-xl font-bold text-gray-900 mb-2">Seat availability unavailable</h2>
            <p class="text-gray-700 mb-5">We couldn’t verify which seats are available. No seats can be selected until availability loads.</p>
            <button id="retryAvailability" class="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2 px-5 rounded-lg">Try again</button>
          </div>
        </div>
      `);
      $root.find("#retryAvailability").one("click", async () => {
        if (task.isCurrent()) {await this.renderBookingForm();}
      });
      return;
    }

    if (!task.isCurrent()) {return;}
    const pricingSections = this.getPricingSections();

    const seatDetails = {};
    for (const id of normalizeOccupiedSeatIds(bookedSeats)) {
      seatDetails[id] = { status: "booked" };
    }

    const blockedSeats = this.getBlockedSeatsForShowtime(this.selectedShowtimeId);
    for (const id of normalizeOccupiedSeatIds(blockedSeats)) {
      if (!seatDetails[id]) {
        seatDetails[id] = { status: "blocked" };
      }
    }

    if (pricingSections.length > 0 && layout.sections) {
      layout.sections.forEach((section, sectionIndex) => {
        const pricing = pricingSections.find((ps) => {
          const byName =
            ps.sectionName &&
            section.name &&
            ps.sectionName.toLowerCase() === section.name.toLowerCase();
          const byTier =
            ps.tier &&
            section.tier &&
            ps.tier.toLowerCase() === section.tier.toLowerCase();
          const byCode =
            ps.sectionCode &&
            section.sectionCode &&
            ps.sectionCode.toLowerCase() ===
            String(section.sectionCode).toLowerCase();
          return byName || byTier || byCode;
        });
        if (pricing) {
          const numbering = section.seatNumbering || {
            globalDirection: "L_TO_R",
            startNumber: 1,
          };

          for (let row = 0; row < section.rows; row++) {
            for (let seat = 0; seat < section.seatsPerRow; seat++) {
              if (shouldOmitSeatIndex(numbering, seat)) {continue;}

              const rowLabel = this.computeRowLabel(section, row);
              const seatNumber = displayedSeatNumber(numbering, seat);
              const sectionKey = section.name || `section-${sectionIndex}`;
              const fullId = generateFullId(sectionKey, rowLabel, seatNumber);
              if (!seatDetails[fullId]) {
                seatDetails[fullId] = {
                  status: "available",
                  price: Number(pricing.basePrice) || 0,
                };
              }
            }
          }
        }
      });
    }

    const seatMapHTML = SeatMap.generateFromLayout(
      layout,
      seatDetails,
      this.selectedSeats,
      true
    );

    const stepContent = await this.renderStepContent();
    if (!task.isCurrent()) {return;}
    const content = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-8">
          <div class="bg-white rounded-lg shadow-md border border-gray-200 p-6 mb-6">
            <div class="flex items-center justify-between mb-4">
              <div>
                <h2 class="text-xl font-bold text-gray-900 flex items-center gap-2">
                  <i class="fas fa-chair text-indigo-600"></i>
                  Seat Map
                </h2>
                <p class="text-sm text-gray-600 mt-1">
                  <i class="fas fa-building mr-1"></i>${venue?.name || this.performanceData.venueName || "Venue"
      }
                </p>
              </div>
              <div class="text-right">
                <p class="text-xs text-gray-500">Selected</p>
                <p class="text-2xl font-bold text-indigo-600">${this.selectedSeats.length
      }</p>
              </div>
            </div>

            <div class="mb-4">
              <div class="flex flex-wrap items-center gap-4 text-sm">
                <div class="flex items-center gap-2">
                  <div class="w-6 h-6 bg-white border-2 border-gray-300 rounded"></div>
                  <span class="text-gray-700">Available</span>
                </div>
                <div class="flex items-center gap-2">
                  <div class="w-6 h-6 bg-indigo-600 border-2 border-indigo-700 rounded"></div>
                  <span class="text-gray-700">Selected</span>
                </div>
                <div class="flex items-center gap-2">
                  <div class="w-6 h-6 bg-gray-400 border-2 border-gray-500 rounded"></div>
                  <span class="text-gray-700">Booked</span>
                </div>
              </div>
            </div>

            <div class="bg-gray-50 rounded-lg border border-gray-200 p-4">
              <div id="seatMap" class="min-h-[500px] flex items-center justify-center">${seatMapHTML}</div>
            </div>
          </div>
          ${stepContent}
        </div>

        <div class="lg:col-span-4">
          ${this.renderBookingSummary()}
        </div>
      </div>
    `;

    this.cleanupBookingInteractions();
    $root.html(content);
    this.attachEventListeners();
  },

  async renderStepContent() {
    switch (this.bookingStep) {
      case 1:
        return await this.renderSeatSelection();
      case 2:
        return await this.renderTicketSelection();
      case 3:
        return this.renderReviewBooking();
      case 4:
        return this.renderBookingSubmission();
      default:
        return "<p>Invalid step</p>";
    }
  },

  async renderSeatSelection() {
    return `
      <div class="bg-white rounded-lg shadow-md border border-gray-200 p-6">
        <h3 class="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
          <i class="fas fa-info-circle text-indigo-600"></i>
          Instructions
        </h3>

        ${this.renderZoneSummary()}

        <div class="mt-4 p-4 bg-indigo-50 border border-indigo-200 rounded-lg">
          <div class="mb-3">
            <p class="text-xs text-gray-600 mb-1">Selected Seats</p>
            <p class="text-sm font-bold text-indigo-900 min-h-[20px]">
              ${this.selectedSeats.length > 0
        ? this.selectedSeats.map((s) => getDisplayLabel(s)).join(", ")
        : "Click on available seats to select"
      }
            </p>
          </div>
          ${FormComponents.button({
        id: "continueToTickets",
        text: "Continue to Tickets",
        icon: "fa-arrow-right",
        color: "indigo",
        fullWidth: true,
        disabled: this.selectedSeats.length === 0,
      })}
        </div>

        <div class="mt-4 p-3 bg-blue-50 border border-blue-200 rounded text-xs text-blue-800">
          <i class="fas fa-lightbulb mr-1"></i>
          <strong>Tip:</strong> Use mouse wheel to zoom, drag to pan around the seat map
        </div>
      </div>
    `;
  },

  getBlockedSeatsForShowtime(showtimeId) {
    const map = this.performanceData?.seatMap || {};
    const blocked = map.blockedSeats || {};
    const showtimeKey = showtimeId === undefined || showtimeId === null ? "" : String(showtimeId);
    return [
      ...Object.entries(map.indexMap || {}).flatMap(([id, seat]) => seat?.unavailable ? [id] : []),
      ...(Array.isArray(blocked[""]) ? blocked[""] : []),
      ...(showtimeKey && Array.isArray(blocked[showtimeKey]) ? blocked[showtimeKey] : []),
    ];
  },

  async getBookedSeats() {
    const data = await performanceService.getAvailability(
      this.performanceData.id,
      this.selectedShowtimeId || null
    );
    const availability = data?.availability || data || {};
    if (!Array.isArray(availability.occupiedSeatIds)) {
      throw new Error("Availability response did not include occupied seats");
    }
    return availability.occupiedSeatIds;
  },

  async renderTicketSelection() {
    let ticketTypes = [];
    try {
      const result = await ticketTypeService.getAll();
      ticketTypes = Array.isArray(result) ? result : [];
    } catch (error) {
      console.error("Error loading ticket types:", error);
      ticketTypes = [];
    }

    if (ticketTypes.length === 0) {
      return `
        <div class="bg-white rounded-lg shadow-md border border-gray-200 p-6">
          <h2 class="text-2xl font-bold text-gray-900 mb-4">
            <i class="fas fa-ticket-alt text-indigo-600 mr-2"></i>
            Assign Ticket Types
          </h2>

          ${FormComponents.infoBox({
        title: "No Ticket Types Available",
        message:
          "Please contact the administrator to configure ticket types.",
        type: "warning",
      })}

          <div class="mt-6 flex gap-3">
            ${FormComponents.button({
        id: "backToSeats",
        text: "Back to Seats",
        icon: "fa-arrow-left",
        color: "gray",
        size: "lg",
      })}
          </div>
        </div>
      `;
    }

    const pricingSections = this.getPricingSections();
    const allAssigned = this.selectedSeats.every(
      (seat) => this.seatTicketTypes[seat]
    );
    const totalPrice = this.calculateTotalPrice();

    return `
      <div class="bg-white rounded-lg shadow-md border border-gray-200 p-6">
        <h2 class="text-2xl font-bold text-gray-900 mb-4">
          <i class="fas fa-ticket-alt text-indigo-600 mr-2"></i>
          Assign Ticket Types to Seats
        </h2>

        ${FormComponents.infoBox({
      title: "Assign Tickets",
      message:
        "Select a ticket type for each seat. You can assign different types to different seats.",
      type: "info",
    })}

        <div class="mt-6 space-y-4">
          ${this.selectedSeats
        .map((seat) => {
          const assigned = this.seatTicketTypes[seat];
          return `
              <div class="border-2 ${assigned ? "border-green-500 bg-green-50" : "border-gray-200"
            } rounded-lg p-4">
                <div class="flex items-center justify-between mb-3">
                  <div class="flex items-center gap-3">
                    <div class="w-12 h-12 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-lg">
                      ${escapeHtml(getDisplayLabel(seat))}
                    </div>
                    <div>
                      <p class="font-bold text-gray-900">Seat ${escapeHtml(getDisplayLabel(seat))}</p>
                      ${(() => {
              const zone = ZonePricing.getSeatZone(
                seat,
                pricingSections
              );
              if (!zone) {
                return "<p class=\"text-xs text-gray-600 font-semibold\">Standard Section</p>";
              }

              const tierLabel = zone.tier ? zone.tier.charAt(0).toUpperCase() + zone.tier.slice(1) : "Standard";
              const zoneColor =
                zone.tier === "premium"
                  ? "text-purple-600"
                  : zone.tier === "economy"
                    ? "text-blue-600"
                    : "text-green-600";

              return `<p class="text-xs ${zoneColor} font-semibold">${escapeHtml(zone.sectionName || "Section")} • ${escapeHtml(tierLabel)}</p>`;
            })()}
                      <p class="text-sm ${assigned ? "text-green-600" : "text-gray-500"
            }">
                        ${assigned
              ? `${escapeHtml(assigned.name)
              } - HKD ${assigned.price.toLocaleString()}`
              : "No ticket assigned"
            }
                      </p>
                    </div>
                  </div>
                  ${assigned
              ? `
                    <div class="text-right">
                      <p class="text-2xl font-bold text-green-600">HKD ${assigned.price.toLocaleString()}</p>
                      <button class="change-ticket-btn text-xs text-indigo-600 hover:text-indigo-800 mt-1" data-seat="${escapeHtml(seat)}">
                        Change
                      </button>
                    </div>
                  `
              : ""
            }
                </div>

                ${!assigned
              ? `
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
                    ${ZonePricing.getTicketTypesWithPrices(
                seat,
                ticketTypes,
                pricingSections,
                this.selectedSeats.length
              )
                .map(
                  (type) => `
                      <button class="assign-ticket-btn text-left p-3 border-2 border-gray-200 rounded-lg hover:border-indigo-500 hover:bg-indigo-50 transition-all"
                              data-seat="${escapeHtml(seat)}"
                              data-ticket='${escapeHtml(JSON.stringify(type))}'>
                        <div class="flex items-center justify-between">
                          <div>
                            <p class="font-semibold text-gray-900 text-sm">${escapeHtml(type.name)
                    }</p>
                            ${type.description
                      ? `<p class="text-xs text-gray-600 mt-0.5">${escapeHtml(type.description)}</p>`
                      : ""
                    }
                            ${type.basePrice && type.price < type.basePrice
                      ? `<p class="text-xs text-green-600 font-semibold mt-0.5">Save HKD ${(
                        type.basePrice - type.price
                      ).toLocaleString()}</p>`
                      : ""
                    }
                          </div>
                          <div class="text-right">
                            ${type.basePrice && type.price < type.basePrice
                      ? `<p class="text-xs text-gray-400 line-through">HKD ${type.basePrice.toLocaleString()}</p>`
                      : ""
                    }
                            <p class="text-lg font-bold text-indigo-600">HKD ${type.price.toLocaleString()}</p>
                          </div>
                        </div>
                      </button>
                    `
                )
                .join("")}
                  </div>
                `
              : ""
            }
              </div>
            `;
        })
        .join("")}
        </div>

        <div class="mt-6 p-4 bg-indigo-600 text-white rounded-lg">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm opacity-90">Total Amount</p>
              <p class="text-2xl font-bold">HKD ${totalPrice.toLocaleString()}</p>
              <p class="text-xs opacity-75 mt-1">
                ${Object.keys(this.seatTicketTypes).length} of ${this.selectedSeats.length
      } seats assigned
              </p>
            </div>
            <i class="fas fa-receipt text-4xl opacity-20"></i>
          </div>
        </div>

        <div class="mt-6 flex gap-3">
          ${FormComponents.button({
        id: "backToSeats",
        text: "Back",
        icon: "fa-arrow-left",
        color: "gray",
        size: "lg",
      })}
          ${FormComponents.button({
        id: "continueToReview",
        text: "Continue to Review",
        icon: "fa-arrow-right",
        color: "indigo",
        size: "lg",
        className: "flex-1",
        disabled: !allAssigned,
      })}
        </div>
      </div>
    `;
  },

  renderReviewBooking() {
    const user = storage.getUser();
    const totalPrice = this.calculateTotalPrice();

    return `
      <div class="bg-white rounded-lg shadow-md border border-gray-200 p-6">
        <h2 class="text-2xl font-bold text-gray-900 mb-4">
          <i class="fas fa-check-circle text-indigo-600 mr-2"></i>
          Review Your Booking
        </h2>

        <div class="space-y-6">
          <div class="bg-indigo-50 border border-indigo-200 rounded-lg p-4">
            <h3 class="font-semibold text-indigo-900 mb-3">Performance Details</h3>
            <div class="space-y-2 text-sm">
              <div class="flex justify-between">
                <span class="text-gray-600">Title:</span>
                <span class="font-medium text-gray-900">${this.performanceData.title
      }</span>
              </div>
              <div class="flex justify-between">
                <span class="text-gray-600">Date:</span>
                <span class="font-medium text-gray-900">${dayjs(
        this.performanceData.date
      ).format("MMM D, YYYY")}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-gray-600">Venue:</span>
                <span class="font-medium text-gray-900">${this.performanceData.venue?.name || this.performanceData.venueName || "Venue"
      }</span>
              </div>
              <div class="flex justify-between">
                <span class="text-gray-600">Conductor:</span>
                <span class="font-medium text-gray-900">${this.performanceData.conductor
      }</span>
              </div>
            </div>
          </div>

          <div class="bg-purple-50 border border-purple-200 rounded-lg p-4">
            <h3 class="font-semibold text-purple-900 mb-3 flex items-center justify-between">
              <span>Seat & Ticket Breakdown</span>
              <span class="text-sm font-normal text-purple-700">${this.selectedSeats.length
      } seat${this.selectedSeats.length > 1 ? "s" : ""}</span>
            </h3>
            <div class="space-y-2">
              ${this.selectedSeats
        .map((seat) => {
          const ticket = this.seatTicketTypes[seat];
          return `
                    <div class="flex items-center justify-between p-2 bg-white rounded-lg border border-purple-200">
                      <div class="flex items-center gap-3">
                        <span class="w-8 h-8 flex items-center justify-center bg-indigo-600 text-white rounded-full text-sm font-bold">${seat}</span>
                        <div>
                          <p class="font-medium text-gray-900">${ticket.name
            }</p>
                          ${ticket.description
              ? `<p class="text-xs text-gray-500">${ticket.description}</p>`
              : ""
            }
                        </div>
                      </div>
                      <span class="text-lg font-bold text-purple-600">$${ticket.price
            }</span>
                    </div>
                  `;
        })
        .join("")}
            </div>
          </div>

          ${user
        ? `
            <div class="bg-gray-50 border border-gray-200 rounded-lg p-4">
              <h3 class="font-semibold text-gray-900 mb-3">Your Information</h3>
              <div class="space-y-2 text-sm">
                <div class="flex justify-between">
                  <span class="text-gray-600">Name:</span>
                  <span class="font-medium text-gray-900">${user.name}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-gray-600">Email:</span>
                  <span class="font-medium text-gray-900">${user.email}</span>
                </div>
              </div>
            </div>
          `
        : `
            <div class="bg-gradient-to-br from-blue-50 to-indigo-50 border-2 border-blue-200 rounded-lg p-5">
              <div class="flex items-start gap-3 mb-4">
                <div class="flex-shrink-0 w-10 h-10 bg-blue-500 rounded-full flex items-center justify-center">
                  <i class="fas fa-user-circle text-white text-lg"></i>
                </div>
                <div class="flex-1">
                  <h3 class="font-bold text-blue-900 text-lg mb-1">Guest Booking</h3>
                  <p class="text-sm text-blue-700">
                    You're booking as a guest. Please provide your contact information to receive booking confirmation.
                  </p>
                </div>
              </div>

              <div class="space-y-3 mb-4">
                ${FormComponents.input({
          id: "guestName",
          type: "text",
          label: "Full Name",
          placeholder: "John Doe",
          required: true,
        })}
                ${FormComponents.input({
          id: "guestEmail",
          type: "email",
          label: "Email Address",
          placeholder: "john@example.com",
          required: true,
        })}
                ${FormComponents.input({
          id: "guestPhone",
          type: "tel",
          label: "Phone Number",
          placeholder: "+852 1234 5678",
          required: true,
        })}
              </div>

              <div class="bg-white border border-blue-200 rounded-lg p-3">
                <p class="text-xs text-gray-600 mb-2">
                  <i class="fas fa-lightbulb text-yellow-500 mr-1"></i>
                  <strong>Tip:</strong> Create an account to easily manage your bookings and get exclusive benefits!
                </p>
                <a href="${ROUTES.AUTH.REGISTER}" data-link class="text-xs text-blue-600 hover:text-blue-800 font-semibold">
                  <i class="fas fa-user-plus mr-1"></i>
                  Create Account After Booking
                </a>
              </div>
            </div>
          `
      }

          <div class="bg-indigo-600 text-white rounded-lg p-6">
            <div class="flex items-center justify-between">
              <div>
                <p class="text-indigo-100 text-sm">Total Amount</p>
                <p class="text-4xl font-bold">$${totalPrice}</p>
                <p class="text-indigo-100 text-xs mt-1">
                  ${this.selectedSeats.length} seat${this.selectedSeats.length > 1 ? "s" : ""
      } with individual pricing
                </p>
              </div>
              <i class="fas fa-dollar-sign text-6xl text-white opacity-20"></i>
            </div>
          </div>
        </div>

        <div class="mt-6 flex gap-3">
          ${FormComponents.button({
        id: "backToTickets",
        text: "Back",
        icon: "fa-arrow-left",
        color: "gray",
        size: "lg",
      })}
          ${FormComponents.button({
        id: "continueToBooking",
        text: "Continue to Booking",
        icon: "fa-arrow-right",
        color: "indigo",
        size: "lg",
        className: "flex-1",
      })}
        </div>
      </div>
    `;
  },

  renderBookingSubmission() {
    const totalPrice = this.calculateTotalPrice();

    return `
      <div class="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div class="bg-indigo-700 px-8 py-6 text-white">
          <p class="text-sm font-medium opacity-90">Booking total</p>
          <p class="text-4xl font-bold mt-1">HKD ${totalPrice.toLocaleString()}</p>
          <p class="text-sm opacity-75 mt-1">${this.selectedSeats.length} seat${this.selectedSeats.length === 1 ? "" : "s"} • ${this.performanceData.title}</p>
        </div>
        <div class="p-8">
          <div class="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-900">
            <h3 class="font-semibold mb-1">No payment is collected here</h3>
            <p>This step submits your booking request. Your booking status and any payment status will be shown after submission.</p>
          </div>
          <div class="mt-8 pt-6 border-t border-gray-200">
            <button id="submitBooking" class="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-4 px-6 rounded-lg transition-colors flex items-center justify-center gap-2">
              <i class="fas fa-ticket-alt"></i>
              <span>${placeBookingButtonLabel(totalPrice)}</span>
            </button>
            <button id="backToReview" class="w-full mt-3 bg-white hover:bg-gray-50 text-gray-700 font-medium py-3 px-6 rounded-lg border border-gray-300">
              <i class="fas fa-arrow-left mr-2"></i>Back to Review
            </button>
          </div>
        </div>
      </div>
    `;
  },

  renderBookingSummary() {
    const totalPrice = this.calculateTotalPrice();
    return BookingSummaryCard.render(
      this.performanceData,
      this.selectedSeats,
      this.seatTicketTypes,
      totalPrice
    );
  },

};
