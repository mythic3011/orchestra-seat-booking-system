// Run only against a newly created disposable PostgreSQL database.
import assert from "node:assert/strict";

assert.equal(process.env.NODE_ENV, "test");
assert.match(process.env.DB_NAME || "", /^orchestra_inventory_test_[a-z0-9_]+$/);
assert.equal(process.env.ORCHESTRA_TEST_DATABASE_RESET, process.env.DB_NAME);

const { default: sequelize } = await import("../src/config/database.js");
const { User } = await import("../src/models/index.js");
const { createUser } = await import("../src/services/userService.js");
const { register } = await import("../src/services/authService.js");
const fields = (name) => ({ name, username: name, email: `${name}@example.invalid`, password: "fixture-only-password" });

try {
  await sequelize.sync({ force: true });
  await User.bulkCreate([
    { ...fields("first"), userId: "000001" },
    { ...fields("third"), userId: "000003" },
  ]);
  // A deleted numeric ID must not make count + 1 collide with the high-water ID.
  const afterGap = await createUser(fields("after-gap"));
  assert.equal(afterGap.userId, "000004");
  await User.create({ ...fields("legacy"), userId: "U00001" });

  const outcomes = await Promise.allSettled(Array.from({ length: 20 }, (_, i) =>
    i % 2 ? createUser(fields(`admin-created-${i}`)) : register(fields(`registered-${i}`))));
  const failed = outcomes.filter((result) => result.status === "rejected");
  assert.equal(failed.length, 0, `Concurrent allocation failed ${failed.length} requests: ${failed.map((r) => r.reason.name).join(", ")}`);
  const ids = outcomes.map((result) => result.value.userId);
  assert.equal(new Set(ids).size, 20);
  assert.ok(ids.every((id) => /^\d{6}$/.test(id)));
  assert.equal(await User.count(), 24);
  // Unrelated uniqueness errors must roll back without being retried.
  await assert.rejects(createUser(fields("after-gap")), /already exists/);

  await User.create({ ...fields("last"), userId: "999999" });
  await assert.rejects(register(fields("exhausted")), /Business user ID range is exhausted/);
  assert.equal(await User.count(), 25);
  console.log("PostgreSQL user allocation checks passed: gaps, legacy IDs, 20 concurrent registrations/admin creates, uniqueness, and exhaustion.");
} catch (error) {
  console.error("CHECK_FAILURE", error.name, error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
