/* global module */
module.exports = {
  async up(queryInterface) {
    // Runtime booking validation and seed generation both accept debit cards.
    await queryInterface.sequelize.query(
      `ALTER TYPE "enum_bookings_paymentMethod" ADD VALUE IF NOT EXISTS 'debit_card'`
    );
  },

  async down() {
    // PostgreSQL cannot remove one enum value without rebuilding its type and
    // potentially invalidating existing bookings. Keep this additive value on
    // rollback; the original booking-table migration owns the enum lifecycle.
  },
};
