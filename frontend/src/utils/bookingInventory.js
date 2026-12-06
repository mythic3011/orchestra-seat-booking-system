/** Legacy bookings without a showtime claim a seat at every showtime. */
export function bookingMatchesShowtime(booking, showtimeId) {
  const assigned = booking.showtimeId ?? booking.showtime?.id;
  return showtimeId === undefined || showtimeId === null ||
    assigned === undefined || assigned === null || assigned === "" ||
    String(assigned) === String(showtimeId);
}
