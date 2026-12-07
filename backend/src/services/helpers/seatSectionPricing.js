import { BadRequestError } from "#utils/errors.js";

export const findSeatSectionPrice = (sections, seat, { performancePricing = false } = {}) => {
  if (!Array.isArray(sections)) {
    throw new BadRequestError("Seat pricing configuration must contain an array of sections");
  }

  let namedSection;
  let tierSection;
  let hasEmptyRow = false;
  for (const section of sections) {
    if (section === null || section === undefined) {
      hasEmptyRow = true;
      continue;
    }
    if (section.sectionName === seat.sectionName) {
      namedSection = section;
      break;
    }
    if (performancePricing && !tierSection && section.tier && section.tier === seat.tier) {
      tierSection = section;
    }
  }

  const section = namedSection ?? tierSection;
  const price = section?.basePrice ?? (performancePricing ? section?.price : undefined);
  if (price !== null && price !== undefined) {
    return price;
  }
  // A blank legacy row is safe to skip only when this catalog supplies a price.
  if (hasEmptyRow) {
    throw new BadRequestError("Seat pricing configuration is incomplete");
  }
  return undefined;
};
