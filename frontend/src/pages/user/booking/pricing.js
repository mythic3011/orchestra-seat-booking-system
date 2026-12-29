import {
  getTierBadge,
} from "@config/tierConfig.js";
import { ZonePricing } from "@utils/booking/zonePricing.js";

export const bookingPricingMethods = {
  getPricingSections() {
    const showtime = this.performanceData.showtimes?.find(
      (entry) => entry.id === this.selectedShowtimeId
    );
    return showtime?.pricing?.sections || this.performanceData.pricingSections || [];
  },

  renderZoneSummary() {
    const sections = this.getPricingSections();
    if (!sections.length) {return "";}
    const rows = ZonePricing.getZoneSummary(sections)
      .map((zone) => {
        const badge = getTierBadge(zone.tier);
        return `<tr class="border-b border-gray-200 hover:bg-gray-100"><td class="py-2 px-3 font-medium text-gray-900">${zone.sectionName
          }</td><td class="py-2 px-3"><span class="px-2 py-1 rounded text-xs font-semibold ${badge}">${zone.tierLabel
          }</span></td><td class="py-2 px-3 text-gray-600">${zone.rowsDisplay
          }</td><td class="py-2 px-3 text-right font-bold text-gray-900">HKD ${zone.basePrice.toLocaleString()}</td></tr>`;
      })
      .join("");
    return `<div class="mt-6 bg-gray-50 rounded-lg p-4 border border-gray-200"><h3 class="text-lg font-semibold text-gray-900 mb-3"><i class="fas fa-tags mr-2"></i>Pricing Zones</h3><div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="border-b border-gray-300"><th class="text-left py-2 px-3 text-gray-700 font-semibold">Section</th><th class="text-left py-2 px-3 text-gray-700 font-semibold">Zone</th><th class="text-left py-2 px-3 text-gray-700 font-semibold">Rows</th><th class="text-right py-2 px-3 text-gray-700 font-semibold">Base Price</th></tr></thead><tbody>${rows}</tbody></table></div><p class="text-xs text-gray-600 mt-3"><i class="fas fa-info-circle mr-1"></i>Final prices vary based on ticket type discounts.</p></div>`;
  },
};
