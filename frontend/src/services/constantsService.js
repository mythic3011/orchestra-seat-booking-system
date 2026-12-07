import { apiClient } from "./apiClient.js";

/**
 * Service for fetching application constants from the backend
 */
class ConstantsService {
    constructor() {
        this.constants = null;
        this.loading = false;
        this.error = null;
        this._request = null;
    }

    /**
     * Fetch all constants from the backend
     * @returns {Promise<Object>} Application constants
     */
    async getAll() {
        if (this.constants) {
            return this.constants;
        }

        if (this._request) {
            return this._request.promise;
        }

        const request = {};
        this._request = request;
        this.loading = true;
        this.error = null;
        request.promise = this._fetchConstants(request);
        return request.promise;
    }

    async _fetchConstants(request) {
        try {
            const response = await apiClient.get("/constants");
            if (this._request === request) {
                this.constants = response.data;
            }
            return response.data;
        } catch (error) {
            if (this._request === request) {
                this.error = error;
                console.error("Failed to fetch constants:", error);
            }
            throw error;
        } finally {
            if (this._request === request) {
                this.loading = false;
                this._request = null;
            }
        }
    }

    /**
     * Get a specific constant by key
     * @param {string} key - The constant key (e.g., 'seatTiers', 'bookingStatuses')
     * @returns {Promise<any>} The constant value
     */
    async get(key) {
        const constants = await this.getAll();
        return constants[key];
    }

    /**
     * Clear cached constants (useful for testing or forcing refresh)
     */
    clearCache() {
        this._request = null;
        this.loading = false;
        this.constants = null;
        this.error = null;
    }

    /**
     * Get seat tier labels
     * @returns {Promise<Object>} Seat tier labels
     */
    async getSeatTierLabels() {
        return this.get("seatTierLabels");
    }

    /**
     * Get booking status labels
     * @returns {Promise<Object>} Booking status labels
     */
    async getBookingStatusLabels() {
        return this.get("bookingStatusLabels");
    }

    /**
     * Get payment status labels
     * @returns {Promise<Object>} Payment status labels
     */
    async getPaymentStatusLabels() {
        return this.get("paymentStatusLabels");
    }

    /**
     * Get all ticket types
     * @returns {Promise<Array>} Default ticket types
     */
    async getTicketTypes() {
        return this.get("defaultTicketTypes");
    }

    /**
     * Get ticket discounts
     * @returns {Promise<Object>} Ticket discounts
     */
    async getTicketDiscounts() {
        return this.get("ticketDiscounts");
    }
}

export const constantsService = new ConstantsService();
export default constantsService;
