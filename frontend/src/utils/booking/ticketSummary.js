import { getDisplayLabel } from "@utils/seatIdHelper.js";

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
