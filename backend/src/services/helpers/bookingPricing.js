import { BadRequestError } from "#utils/errors.js";

const PRICE_TOLERANCE_CENTS = 1;

const hasClientValue = (value) => value !== undefined && value !== null && value !== "";
const toCents = (value) => Math.round(Number(value) * 100);
const isWithinPriceTolerance = (amount, expectedCents) => {
  const minimum = (expectedCents - PRICE_TOLERANCE_CENTS) / 100;
  const maximum = (expectedCents + PRICE_TOLERANCE_CENTS) / 100;
  return amount >= minimum && amount <= maximum;
};

/**
 * Replace client ticket prices with server `calculateSeatPrice` results.
 * Rejects a request when a provided ticket price or total amount does not match.
 *
 * @param {Array<Object>} seatTickets
 * @param {Object} performance
 * @param {number|string|null|undefined} clientAmount
 * @param {Function} priceFn
 * @returns {{seatTickets: Array<Object>, totalAmount: number}}
 * @throws {BadRequestError}
 */
export const applyServerAuthoritativePricing = (
  seatTickets,
  performance,
  clientAmount,
  priceFn
) => {
  const priced = [];
  let totalAmountCents = 0;

  for (const seatTicket of seatTickets) {
    let quote;
    try {
      quote = priceFn(seatTicket.seatId, performance, seatTicket);
    } catch (error) {
      if (error instanceof BadRequestError) {
        throw error;
      }
      throw new BadRequestError(`Unable to price seat ${seatTicket.seatId}`);
    }
    const serverPrice = Number(quote?.price ?? quote);
    const basePrice = Number(quote?.basePrice ?? serverPrice);

    if (!Number.isFinite(serverPrice) || serverPrice <= 0) {
      throw new BadRequestError(`Unable to price seat ${seatTicket.seatId}`);
    }
    const serverPriceCents = toCents(serverPrice);
    if (serverPriceCents <= 0) {
      throw new BadRequestError(`Unable to price seat ${seatTicket.seatId}`);
    }
    if (hasClientValue(seatTicket.price)) {
      const clientPrice = Number(seatTicket.price);
      if (!Number.isFinite(clientPrice) || clientPrice <= 0) {
        throw new BadRequestError("Invalid ticket price");
      }
      if (!isWithinPriceTolerance(clientPrice, serverPriceCents)) {
        throw new BadRequestError("Ticket price does not match server price");
      }
    }

    priced.push({
      ...seatTicket,
      price: serverPriceCents / 100,
      basePrice: toCents(basePrice) / 100,
      ticketTypeName: quote?.ticketTypeName ?? seatTicket.ticketTypeName,
    });
    totalAmountCents += serverPriceCents;
  }

  const totalAmount = totalAmountCents / 100;

  if (hasClientValue(clientAmount)) {
    const numericAmount = Number(clientAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      throw new BadRequestError("Invalid booking amount");
    }
    if (!isWithinPriceTolerance(numericAmount, totalAmountCents)) {
      throw new BadRequestError(
        `Total amount mismatch: calculated ${totalAmount} from seatTickets, but received ${clientAmount}`
      );
    }
  }

  return { seatTickets: priced, totalAmount };
};

export const NEW_BOOKING_STATUS = "pending";
export const NEW_BOOKING_PAYMENT_STATUS = "pending";
