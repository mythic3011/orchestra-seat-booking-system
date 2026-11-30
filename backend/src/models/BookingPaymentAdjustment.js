import { DataTypes } from "sequelize";
import sequelize from "#config/database.js";

export default sequelize.define("BookingPaymentAdjustment", {
  bookingId: { type: DataTypes.INTEGER, allowNull: false },
  previousTotal: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  newTotal: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  createdAt: { type: DataTypes.DATE, allowNull: false },
  resolvedAt: DataTypes.DATE,
  resolvedBy: DataTypes.UUID,
}, {
  tableName: "booking_payment_adjustments",
  updatedAt: false,
});
