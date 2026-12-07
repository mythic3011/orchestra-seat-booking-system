import { DataTypes } from "sequelize";
import sequelize from "#config/database.js";
import { BOOKING_AMOUNT_PRECISION, BOOKING_AMOUNT_SCALE } from "#utils/bookingAmounts.js";

export default sequelize.define("BookingPaymentAdjustment", {
  bookingId: { type: DataTypes.INTEGER, allowNull: false },
  previousTotal: { type: DataTypes.DECIMAL(BOOKING_AMOUNT_PRECISION, BOOKING_AMOUNT_SCALE), allowNull: false },
  newTotal: { type: DataTypes.DECIMAL(BOOKING_AMOUNT_PRECISION, BOOKING_AMOUNT_SCALE), allowNull: false },
  createdAt: { type: DataTypes.DATE, allowNull: false },
  resolvedAt: DataTypes.DATE,
  resolvedBy: DataTypes.UUID,
}, {
  tableName: "booking_payment_adjustments",
  updatedAt: false,
});
