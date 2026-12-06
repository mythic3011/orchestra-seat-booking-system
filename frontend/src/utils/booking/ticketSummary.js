import { getDisplayLabel, parseFullId } from "@utils/seatIdHelper.js";

function describeTicket({ seatId, seatLabel, section, tier, ticketTypeName, price }) {
  const parsed = parseFullId(seatId);
  return {
    seatId,
    label: seatLabel || getDisplayLabel(seatId),
    section: section || parsed?.sectionSlug.replace(/-/g, " ") || "",
    tier: tier || "",
    ticketName: ticketTypeName || "Standard",
    price,
  };
}

/** Display rows prefer current assignments, then legacy ticket mappings, then seats. */
export function getBookingTicketRows(booking) {
  if (Array.isArray(booking.seatTickets) && booking.seatTickets.length) {
    return booking.seatTickets.map(describeTicket);
  }

  const legacyTickets = Object.entries(booking.seatTicketTypes || {});
  if (legacyTickets.length) {
    return legacyTickets.map(([seatId, ticket]) => describeTicket({
      seatId,
      seatLabel: ticket.seatLabel,
      section: ticket.section,
      tier: ticket.tier || ticket.category,
      ticketTypeName: ticket.name,
      price: ticket.price,
    }));
  }

  const seats = Array.isArray(booking.seats) ? booking.seats : booking.seats ? [booking.seats] : [];
  return seats.map((seat) => describeTicket({
    seatId: typeof seat === "string" ? seat : String(seat.fullId || seat.seatId || seat.seatNumber || ""),
    seatLabel: typeof seat === "string" ? undefined : seat.displayLabel || seat.seatNumber,
    section: typeof seat === "string" ? undefined : seat.sectionName,
    ticketTypeName: booking.ticketType,
    price: (booking.amount ?? booking.totalAmount ?? 0) / seats.length,
  }));
}

export function summarizeSeatTickets(seatTickets) {
  if (!Array.isArray(seatTickets) || !seatTickets.length) {
    return null;
  }
  const seatLabels = seatTickets.map((ticket) => ticket.seatLabel || getDisplayLabel(ticket.seatId));
  const ticketTypes = [...new Set(seatTickets.map((ticket) => ticket.ticketTypeName))];
  return {
    seatLabels,
    ticketInfo: ticketTypes.length === 1 ? ticketTypes[0] : `${ticketTypes.length} types`,
    isNewFormat: true,
  };
}
