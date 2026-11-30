import { DataTypes } from "sequelize";
import sequelize from "#config/database.js";

export default sequelize.define("BookingSeatReview", {
  bookingId: { type: DataTypes.INTEGER, allowNull: false },
  winnerBookingId: DataTypes.INTEGER,
  seatId: { type: DataTypes.STRING, allowNull: false },
  excludedFromOccupancy: { type: DataTypes.BOOLEAN, allowNull: false },
  createdAt: { type: DataTypes.DATE, allowNull: false },
  resolvedAt: DataTypes.DATE,
}, {
  tableName: "booking_seat_reviews",
  updatedAt: false,
});
