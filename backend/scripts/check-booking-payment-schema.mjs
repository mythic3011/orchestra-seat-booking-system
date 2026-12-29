import assert from "node:assert/strict";
import { createRequire } from "node:module";

assert.equal(process.env.NODE_ENV, "test");
assert.match(process.env.DB_NAME || "", /^orchestra_inventory_test_[a-z0-9_]+$/);
assert.equal(process.env.ORCHESTRA_TEST_DATABASE_RESET, process.env.DB_NAME);
const { default: sequelize } = await import("../src/config/database.js");
const require = createRequire(import.meta.url);
const migration = require("../src/db/migrations/20261206000018-add-debit-card-payment-method.cjs");
try {
  assert.equal((await sequelize.query("SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'"))[0][0].count, 0);
  // Reproduce the historical migration's enum, including its legacy values.
  await sequelize.query(`CREATE TYPE "enum_bookings_paymentMethod" AS ENUM ('credit_card', 'ailpay', 'wechat', 'paypal', 'bank_transfer', 'cash')`);
  await sequelize.query(`CREATE TABLE payment_fixture (method "enum_bookings_paymentMethod" NOT NULL)`);
  await sequelize.query("INSERT INTO payment_fixture (method) VALUES ('ailpay'), ('wechat')");
  await assert.rejects(sequelize.query("INSERT INTO payment_fixture (method) VALUES ('debit_card')"),
    (error) => error.parent?.code === "22P02");
  await migration.up(sequelize.getQueryInterface());
  await migration.up(sequelize.getQueryInterface());
  await sequelize.query("INSERT INTO payment_fixture (method) VALUES ('debit_card')");
  await migration.down(sequelize.getQueryInterface());
  const rows = (await sequelize.query("SELECT method FROM payment_fixture ORDER BY method::text"))[0];
  assert.deepEqual(rows.map((row) => row.method), ["ailpay", "debit_card", "wechat"]);
  console.log("PostgreSQL payment enum upgrade passed: reproduced debit-card rejection, additive/idempotent upgrade, legacy rows preserved, and documented additive rollback.");
} catch {
  console.error("CHECK_FAILURE Payment enum verification failed");
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
