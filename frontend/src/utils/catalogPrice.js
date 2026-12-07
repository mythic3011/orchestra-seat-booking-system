/**
 * @file catalogPrice.js
 * @description Scalar price reads shared by catalogue summaries and performance cards.
 */

export const readPositivePrice = (value) => {
  if (typeof value !== "number" && typeof value !== "string") {
    return null;
  }
  if (typeof value === "string" && value.trim() === "") {
    return null;
  }
  const price = typeof value === "number" ? value : Number(value);
  return Number.isFinite(price) && price > 0 ? price : null;
};

const readEntryPrice = (entry, primary, secondary) => {
  if (!entry || typeof entry !== "object") {
    return null;
  }
  return readPositivePrice(entry[primary] || entry[secondary]);
};

export const minimumPositivePrice = (entries, primary, secondary) => {
  if (!Array.isArray(entries)) {
    return null;
  }
  let minimum = null;
  for (const entry of entries) {
    const price = readEntryPrice(entry, primary, secondary);
    if (price === null) {
      continue;
    }
    minimum = minimum === null ? price : Math.min(minimum, price);
  }
  return minimum;
};

export const startingPrice = (performance) => {
  const ticketMinimum = minimumPositivePrice(performance?.ticketTypes, "price", "basePrice");
  if (ticketMinimum !== null) {
    return ticketMinimum;
  }
  const sectionMinimum = minimumPositivePrice(performance?.pricingSections, "basePrice", "price");
  if (sectionMinimum !== null) {
    return sectionMinimum;
  }
  return readPositivePrice(performance?.price || performance?.basePrice) ?? 0;
};

export const displayedMinimumPrice = (performance) => {
  const ticketMinimum = minimumPositivePrice(performance?.ticketTypes, "price", "basePrice");
  const sectionMinimum = minimumPositivePrice(performance?.pricingSections, "basePrice", "price");
  if (ticketMinimum !== null && sectionMinimum !== null) {
    return Math.min(ticketMinimum, sectionMinimum);
  }
  return ticketMinimum ?? sectionMinimum ?? readPositivePrice(performance?.price || performance?.basePrice);
};

export const sectionFirstPrice = (performance) =>
  minimumPositivePrice(performance?.pricingSections, "basePrice", "price") ??
  minimumPositivePrice(performance?.ticketTypes, "price", "basePrice") ??
  readPositivePrice(performance?.price || performance?.basePrice);
