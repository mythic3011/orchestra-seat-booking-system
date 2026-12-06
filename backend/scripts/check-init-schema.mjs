import assert from "node:assert/strict";

assert.equal(process.env.NODE_ENV, "test");
assert.match(process.env.DB_NAME || "", /^orchestra_inventory_test_[a-z0-9_]+$/);
assert.equal(process.env.ORCHESTRA_TEST_DATABASE_RESET, process.env.DB_NAME);
const { default: sequelize } = await import("../src/config/database.js");
const { syncDatabaseSchema } = await import("../src/db/autoSetup.js");

try {
  assert.equal((await sequelize.query("SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'"))[0][0].count, 0);
  assert.equal(await syncDatabaseSchema(), true);
  const views = (await sequelize.query("SELECT table_name FROM information_schema.views WHERE table_schema = 'public' ORDER BY table_name"))[0];
  assert.deepEqual(views.map((view) => view.table_name), [
    "admin_stats_view", "bookings_view", "performance_stats_view", "user_stats_view", "venue_stats_view",
  ]);
  assert.equal(await syncDatabaseSchema(), true);
  await sequelize.query("DROP VIEW bookings_view");
  await sequelize.query("CREATE VIEW bookings_view AS SELECT 1 AS incompatible_column");
  await assert.rejects(syncDatabaseSchema(), (error) => error.name === "SequelizeDatabaseError");
  console.log("PostgreSQL schema initialization checks passed: fresh schema, five required views, repeat initialization, and propagated conflicting-view failure.");
} catch (error) {
  console.error("CHECK_FAILURE", error.name, "Schema initialization verification failed");
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
