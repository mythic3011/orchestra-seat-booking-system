const assignedShowtimeId = (booking) => booking.showtimeId ?? booking.showtime?.id;

/** Empty legacy IDs do not identify a single showtime. */
export function hasShowtimeId(id) {
  return id !== undefined && id !== null && id !== "";
}

/** Legacy bookings without a showtime claim a seat at every showtime. */
export function bookingMatchesShowtime(booking, showtimeId) {
  const assigned = assignedShowtimeId(booking);
  return showtimeId === undefined || showtimeId === null ||
    !hasShowtimeId(assigned) ||
    String(assigned) === String(showtimeId);
}

/** An unassigned legacy booking has no single showtime to display or export. */
export function findBookingShowtime(booking, performance) {
  const assigned = assignedShowtimeId(booking);
  if (!hasShowtimeId(assigned)) { return null; }
  return performance?.showtimes?.find((showtime) => String(showtime.id) === String(assigned)) || null;
}
