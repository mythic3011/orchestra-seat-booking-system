import User from "./User.js";
import Performance from "./Performance.js";
import Booking from "./Booking.js";
import Venue from "./Venue.js";
import TicketType from "./TicketType.js";
import SeatOccupancy from "./SeatOccupancy.js";
import BookingSeatReview from "./BookingSeatReview.js";
import BookingPaymentAdjustment from "./BookingPaymentAdjustment.js";

Performance.belongsTo(Venue, { foreignKey: "venueId", as: "venue" });
Venue.hasMany(Performance, { foreignKey: "venueId", as: "performances" });

Booking.belongsTo(User, { foreignKey: "userId", as: "user" });
User.hasMany(Booking, { foreignKey: "userId", as: "bookings" });

Booking.belongsTo(Performance, {
  foreignKey: "performanceId",
  as: "performance",
});
Performance.hasMany(Booking, { foreignKey: "performanceId", as: "bookings" });

SeatOccupancy.belongsTo(Booking, { foreignKey: "bookingId", as: "booking" });
Booking.hasMany(SeatOccupancy, { foreignKey: "bookingId", as: "seatOccupancies" });
Booking.hasMany(BookingSeatReview, { foreignKey: "bookingId", as: "seatReviews" });

export { User, Performance, Booking, Venue, TicketType, SeatOccupancy, BookingSeatReview, BookingPaymentAdjustment };

export default {
  User,
  Performance,
  Booking,
  Venue,
  TicketType,
  SeatOccupancy,
  BookingSeatReview,
  BookingPaymentAdjustment,
};
