// Run only against a newly created disposable PostgreSQL database.
import assert from "node:assert/strict";

assert.equal(process.env.NODE_ENV, "test", "NODE_ENV must be test");
assert.match(process.env.DB_NAME || "", /^orchestra_inventory_test_[a-z0-9_]+$/);
assert.equal(process.env.ORCHESTRA_TEST_DATABASE_RESET, process.env.DB_NAME,
  "Explicitly authorize resetting this disposable database");

const { default: sequelize } = await import("../src/config/database.js");
const { User, Venue, Performance, Booking, SeatOccupancy, TicketType, BookingPaymentAdjustment } = await import("../src/models/index.js");
const performances = await import("../src/services/performanceService.js");
const bookings = await import("../src/services/bookingService.js");
const venues = await import("../src/services/venueService.js");

try {
  await sequelize.sync({ force: true });
  const venue = await Venue.create({ name: "Test hall", address: "Test fixture", capacity: 4,
    layout: { sections: [{ name: "Hall", rows: 1, seatsPerRow: 4, startRow: "A" }],
      conditions: { brokenSeats: ["hall-a4"] } } });
  const user = await User.create({ userId: "U00001", username: "inventory-test", email: "inventory@example.invalid",
    name: "Inventory Test", password: "test-only-password" });
  await TicketType.create({ id: "adult", name: "Adult", discount: 1 });
  const created = await performances.createPerformance({ title: "Inventory test", composer: "Test",
    venueId: venue.id, date: "2099-01-01T12:00:00Z", status: "on_sale",
    pricingSections: [{ sectionName: "Hall", basePrice: 10 }],
    showtimes: [{ dateTime: "2099-01-01T12:00:00Z" }, { dateTime: "2099-01-02T12:00:00Z" }] });
  assert.equal(created.totalSeats, 8);
  assert.equal(created.availableSeats, 6);
  const [first, second] = created.showtimes.map((st) => st.id);
  assert.deepEqual(created.showtimes.map((st) => st.totalSeats), [4, 4]);

  const reserve = (showtimeId, seatId) => bookings.createBooking({ performanceId: created.id, showtimeId,
    seats: [seatId], amount: 10, paymentMethod: "cash" }, user.id);
  const concurrent = await Promise.allSettled([reserve(first, "hall-a1"), reserve(first, "hall-a1")]);
  assert.equal(concurrent.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(concurrent.filter((item) => item.status === "rejected")[0].reason.statusCode, 409);
  assert.equal(await SeatOccupancy.count(), 1);
  await reserve(second, "hall-a1"); // Same seat in another showtime is available.
  assert.equal(await SeatOccupancy.count(), 2);
  await assert.rejects(reserve(first, "hall-a4"), /unavailable/);
  await performances.batchUpdateSeatStatus(created.id, second, ["hall-a2"], "blocked");
  await assert.rejects(reserve(second, "hall-a2"), /unavailable/);

  // An old unassigned booking must protect the seat in every showtime even
  // without an occupancy row, including when an administrator tries to block it.
  const legacy = await Booking.create({ bookingReference: "LEGACY-INVENTORY", userId: user.id,
    performanceId: created.id, seats: ["hall-a3"], seatCount: 1, amount: 10, totalAmount: 10, status: "confirmed" });
  await assert.rejects(reserve(first, "hall-a3"), /already booked|Not enough seats/);
  await assert.rejects(performances.batchUpdateSeatStatus(created.id, second, ["hall-a3"], "blocked"), /booked seats/);
  await performances.updatePerformanceStatusByAvailability(created.id);
  const summary = await performances.getPerformanceAvailability(created.id, null, { transaction: undefined, excludeBookingId: -1 });
  assert.deepEqual([summary.totalSeats, summary.bookedSeats, summary.blockedSeats, summary.availableSeats], [8, 4, 3, 1]);
  const details = await performances.getPerformanceById(created.id);
  assert.deepEqual([details.totalSeats, details.bookedSeats, details.availableSeats], [8, 4, 1]);
  const stored = await Performance.findByPk(created.id);
  assert.deepEqual([stored.totalSeats, stored.bookedSeats, stored.availableSeats], [8, 4, 1]);
  await bookings.updateBooking(legacy.id, { status: "cancelled" }, null, true);
  assert.equal((await performances.getPerformanceAvailability(created.id)).availableSeats, 3);

  // Race blocking against a reservation. Both paths serialize on Performance.
  const race = await Promise.allSettled([
    reserve(first, "hall-a3"),
    performances.batchUpdateSeatStatus(created.id, first, ["hall-a3"], "blocked"),
  ]);
  assert.equal(race.filter((item) => item.status === "fulfilled").length, 1);
  const final = await performances.getPerformanceById(created.id);
  assert.equal(final.availableSeats, 2);
  assert.equal(final.totalSeats, 8);
  const blockedBeforeRebuild = final.seatMap.blockedSeats;
  const rebuilt = await performances.rebuildSeatMap(created.id);
  assert.equal(rebuilt.afterTotal, 8);
  assert.deepEqual((await performances.getPerformanceById(created.id)).seatMap.blockedSeats, blockedBeforeRebuild);
  await assert.rejects(performances.updatePerformance(created.id, { showtimes: [{ id: "replacement" }] }), /Cannot remove a showtime/);
  const renamed = await performances.updatePerformance(created.id, { title: "Renamed", totalSeats: 999, bookedSeats: 999, seatMap: {} });
  assert.equal(renamed.totalSeats, 8);
  assert.equal(renamed.availableSeats, 2);
  const otherVenue = await Venue.create({ name: "Other hall", address: "Test fixture", capacity: 4, layout: venue.layout });
  await assert.rejects(performances.updatePerformance(created.id, { venueId: otherVenue.id }), /Cannot change venue/);

  const another = await performances.createPerformance({ title: "Linked performance", composer: "Test",
    venueId: venue.id, date: "2099-01-01T12:00:00Z", status: "on_sale",
    showtimes: [{ dateTime: "2099-01-01T12:00:00Z" }, { dateTime: "2099-01-02T12:00:00Z" }] });
  await performances.batchUpdateSeatStatus(another.id, another.showtimes[0].id, ["hall-a4"], "blocked");
  const shortened = globalThis.structuredClone(venue.layout);
  shortened.sections[0].seatsPerRow = 3;
  await assert.rejects(venues.updateVenue(venue.id, { layout: shortened }), /Cannot remove booked or blocked seats/);
  // The first linked performance was updated before the second rejected the
  // layout. All performance maps and the venue edit must roll back together.
  assert.equal((await Venue.findByPk(venue.id)).layout.sections[0].seatsPerRow, 4);
  assert.equal((await Performance.findByPk(created.id)).totalSeats, 8);
  assert.equal((await Performance.findByPk(another.id)).totalSeats, 8);

  const expanded = globalThis.structuredClone(venue.layout);
  expanded.sections[0].seatsPerRow = 5;
  await venues.updateVenue(venue.id, { layout: expanded, capacity: 5 });
  assert.equal((await Performance.findByPk(created.id)).totalSeats, 10);
  assert.equal((await performances.getPerformanceAvailability(created.id)).availableSeats, 4);
  assert.deepEqual((await Performance.findByPk(created.id)).seatMap.blockedSeats, blockedBeforeRebuild);
  const reduced = await performances.updatePerformance(another.id, { showtimes: [another.showtimes[0]] });
  assert.equal(reduced.totalSeats, 5);
  assert.equal(reduced.availableSeats, 4);
  // Whichever action wins the venue lock, a concurrent creation must end with
  // the committed layout, rather than publishing a stale map after propagation.
  for (let capacity = 6; capacity <= 8; capacity++) {
    const layout = globalThis.structuredClone(expanded);
    layout.sections[0].seatsPerRow = capacity;
    const [, concurrentPerformance] = await Promise.all([
      venues.updateVenue(venue.id, { layout, capacity }),
      performances.createPerformance({ title: "Concurrent creation", composer: "Test", venueId: venue.id,
        date: "2099-01-01T12:00:00Z", showtimes: [{ dateTime: "2099-01-01T12:00:00Z" }] }),
    ]);
    assert.equal((await Performance.findByPk(concurrentPerformance.id)).totalSeats, capacity);
    assert.equal((await Performance.findByPk(created.id)).totalSeats, capacity * 2);
  }
  const movePerformance = await performances.createPerformance({ title: "Ticket movement fixture", composer: "Test",
    venueId: venue.id, date: "2099-01-01T12:00:00Z", status: "on_sale",
    pricingSections: [{ sectionName: "Hall", basePrice: 10 }],
    showtimes: [{ dateTime: "2099-01-01T12:00:00Z" }] });
  await TicketType.create({ id: "child", name: "Child", discount: 0.5 });
  const moving = await bookings.createBooking({ performanceId: movePerformance.id,
    showtimeId: movePerformance.showtimes[0].id, paymentMethod: "cash",
    seatTickets: [
      { seatId: "hall-a1", seatLabel: "A1", ticketTypeId: "child", ticketTypeName: "Child" },
      { seatId: "hall-a2", seatLabel: "A2", ticketTypeId: "adult", ticketTypeName: "Adult" },
      { seatId: "hall-a3", seatLabel: "A3", ticketTypeId: "child", ticketTypeName: "Child" },
    ] }, user.id);
  const moved = await bookings.updateBooking(moving.id, { seats: ["hall-a2", "hall-a5", "hall-a6", "hall-a7"] }, null, true);
  assert.deepEqual(moved.seatTickets.map(({ seatId, ticketTypeId, price }) => [seatId, ticketTypeId, price]), [
    ["hall-a2", "adult", 10], ["hall-a5", "child", 5], ["hall-a6", "child", 5], ["hall-a7", "adult", 10],
  ]);
  assert.equal(Number(moved.totalAmount), 30);
  assert.equal(await SeatOccupancy.count({ where: { bookingId: moving.id } }), 4);
  const smaller = await bookings.updateBooking(moving.id, { seats: ["hall-a5", "hall-a6"] }, null, true);
  assert.deepEqual(smaller.seatTickets.map(({ ticketTypeId }) => ticketTypeId), ["child", "child"]);
  assert.equal(Number(smaller.totalAmount), 10);
  assert.equal(await SeatOccupancy.count({ where: { bookingId: moving.id } }), 2);
  assert.equal(await BookingPaymentAdjustment.count({ where: { bookingId: moving.id } }), 2);
  await assert.rejects(bookings.updateBooking(moving.id, { seats: ["hall-a4"] }, null, true), /unavailable/);
  assert.equal(Number((await Booking.findByPk(moving.id)).totalAmount), 10);
  assert.equal(await SeatOccupancy.count({ where: { bookingId: moving.id } }), 2);
  console.log("PostgreSQL inventory checks passed: booking/blocking races, legacy claims, broken seats, cancellation, aggregate counters, safe map rebuilds, showtime identity, atomic venue propagation/rollback, and seat moves preserving ticket types, prices, claims, and payment adjustments.");
} finally {
  await sequelize.close();
}
