module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      const bookingReference = {
        type: Sequelize.INTEGER,
        references: { model: "bookings", key: "id" },
        onDelete: "CASCADE",
      };
      const id = { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true };
      const timestamp = { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn("NOW") };
      await queryInterface.createTable("booking_payment_adjustments", {
        id,
        bookingId: { ...bookingReference, allowNull: false },
        previousTotal: { type: Sequelize.DECIMAL(10, 2), allowNull: false },
        newTotal: { type: Sequelize.DECIMAL(10, 2), allowNull: false },
        createdAt: timestamp,
        resolvedAt: { type: Sequelize.DATE },
        resolvedBy: { type: Sequelize.UUID },
      }, { transaction });
      await queryInterface.addIndex("booking_payment_adjustments", ["bookingId", "resolvedAt"], { transaction });
      await queryInterface.createTable("booking_seat_reviews", {
        id,
        bookingId: { ...bookingReference, allowNull: false },
        winnerBookingId: { ...bookingReference, onDelete: "SET NULL" },
        seatId: { type: Sequelize.STRING, allowNull: false },
        excludedFromOccupancy: { type: Sequelize.BOOLEAN, allowNull: false },
        createdAt: timestamp,
        resolvedAt: { type: Sequelize.DATE },
      }, { transaction });
      await queryInterface.addIndex("booking_seat_reviews", ["bookingId", "seatId"], {
        unique: true,
        transaction,
      });

      // Prevent a booking write from racing the historical snapshot.
      await sequelize.query("LOCK TABLE bookings IN SHARE ROW EXCLUSIVE MODE", { transaction });
      await sequelize.query(`
        CREATE TEMP TABLE historical_booking_claims ON COMMIT DROP AS
        WITH raw_claims AS (
          SELECT DISTINCT b.id AS "bookingId", b."performanceId", b.status, b."bookingDate",
            COALESCE(b."showtimeId", '') AS "showtimeKey",
            lower(trim(CASE jsonb_typeof(entry)
              WHEN 'string' THEN entry #>> '{}'
              WHEN 'object' THEN COALESCE(entry->>'fullId', entry->>'seatId', entry->>'id')
            END)) AS "seatId"
          FROM bookings b
          CROSS JOIN LATERAL jsonb_array_elements(
            (CASE WHEN jsonb_typeof(b.seats) = 'array' THEN b.seats ELSE '[]'::jsonb END) ||
            (CASE WHEN jsonb_typeof(b."seatTickets") = 'array' THEN b."seatTickets" ELSE '[]'::jsonb END)
          ) AS entries(entry)
          WHERE b.status IN ('pending', 'confirmed')
        ), canonical_claims AS (
          SELECT DISTINCT c."bookingId", c."performanceId", c.status, c."bookingDate", c."showtimeKey",
            COALESCE(
              CASE WHEN (p."seatMap"->'indexMap') ? c."seatId" THEN c."seatId" END,
              CASE WHEN matches.count = 1 THEN matches.id END,
              c."seatId"
            ) AS "seatId"
          FROM raw_claims c
          JOIN performances p ON p.id = c."performanceId"
          LEFT JOIN LATERAL (
            SELECT count(*) AS count, min(key) AS id
            FROM jsonb_object_keys(
              CASE WHEN jsonb_typeof(p."seatMap"->'indexMap') = 'object'
                THEN p."seatMap"->'indexMap' ELSE '{}'::jsonb END
            ) AS keys(key)
            WHERE right(key, length(c."seatId") + 1) = '-' || c."seatId"
          ) matches ON NOT ((p."seatMap"->'indexMap') ? c."seatId")
          WHERE c."seatId" <> '' AND length(c."seatId") <= 255
        )
        SELECT *, count(*) OVER claim AS contenders,
          first_value("bookingId") OVER claim AS first_id,
          first_value(status) OVER claim AS first_status
        FROM canonical_claims
        WINDOW claim AS (
          PARTITION BY "performanceId", "showtimeKey", "seatId"
          ORDER BY (status = 'confirmed') DESC, "bookingDate", "bookingId"
          ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
        )
      `, { transaction });
      await sequelize.query(`
        INSERT INTO booking_seat_reviews ("bookingId", "winnerBookingId", "seatId", "excludedFromOccupancy")
        SELECT "bookingId", CASE WHEN first_status = 'confirmed' THEN first_id END,
          "seatId", first_status = 'confirmed'
        FROM historical_booking_claims
        WHERE contenders > 1 AND (first_status <> 'confirmed' OR "bookingId" <> first_id)
      `, { transaction });
      await sequelize.query(`
        INSERT INTO seat_occupancies ("bookingId", "performanceId", "showtimeKey", "seatId")
        SELECT "bookingId", "performanceId", "showtimeKey", "seatId"
        FROM historical_booking_claims
        WHERE contenders = 1 OR (first_status = 'confirmed' AND "bookingId" = first_id)
        ON CONFLICT ("performanceId", "showtimeKey", "seatId")
        DO UPDATE SET "bookingId" = EXCLUDED."bookingId", "updatedAt" = NOW()
        WHERE seat_occupancies."bookingId" <> EXCLUDED."bookingId"
      `, { transaction });
    });
  },

  async down() {
    throw new Error("Booking review history and reassigned claims require a forward migration");
  },
};
