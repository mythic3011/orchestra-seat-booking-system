# Booking workflows

[Back to the project](../README.md)

## Customer booking

1. Browse performances and open a performance.
2. Select available seats on the venue map.
3. Choose a ticket type for each seat and review the total.
4. Submit the booking and inspect its status in the booking history.

The [booking recording](../docs/demo/booking-flow.mp4) uses a local sample database and ends with a pending booking. It does not collect payment.

![Ticket types assigned to two seats](../docs/demo/ticket-types.png)

## Admin seat and payment review

An admin seat change recalculates the price using the current showtime and ticket rules. Retained seats keep their ticket types, replacement seats reuse the removed seats' types, and additional seats use the adult ticket type.

If the total changes, open **Seat and Payment Review** on the booking to inspect the adjustment. Mark it reconciled after verifying the collection or refund outside the application.

Use **Seat or payment review needed** in the admin bookings page to find open cases. The historical backfill retains the earliest confirmed reservation on a contested seat, breaking ties by booking ID. Other claimants keep their booking records and receive an open seat review. If all claimants are pending, the seat remains unavailable until an admin resolves the conflict. The backfill is a forward only migration.

## Further reading

- [Seat selection](../docs/demo/seat-selection.png)
- [Pending booking](../docs/demo/pending-booking.png)
