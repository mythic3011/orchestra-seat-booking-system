const assignedShowtimeId = (booking) => booking.showtimeId ?? booking.showtime?.id;

/** Legacy bookings without a showtime claim a seat at every showtime. */
export function bookingMatchesShowtime(booking, showtimeId) {
  const assigned = assignedShowtimeId(booking);
  return showtimeId === undefined || showtimeId === null ||
    assigned === undefined || assigned === null || assigned === "" ||
    String(assigned) === String(showtimeId);
}

/** An unassigned legacy booking has no single showtime to display or export. */
export function findBookingShowtime(booking, performance) {
  const assigned = assignedShowtimeId(booking);
  if (assigned === undefined || assigned === null || assigned === "") { return null; }
  return performance?.showtimes?.find((showtime) => String(showtime.id) === String(assigned)) || null;
}
