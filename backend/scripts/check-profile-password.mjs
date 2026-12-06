import assert from "node:assert/strict";

assert.equal(process.env.NODE_ENV, "test");
assert.match(process.env.DB_NAME || "", /^orchestra_inventory_test_[a-z0-9_]+$/);
assert.equal(process.env.ORCHESTRA_TEST_DATABASE_RESET, process.env.DB_NAME);

const { default: sequelize } = await import("../src/config/database.js");
const { User } = await import("../src/models/index.js");
const { createUser, updateUser } = await import("../src/services/userService.js");
const { login } = await import("../src/services/authService.js");
try {
  await sequelize.sync({ force: true });
  const oldPassword = " original & <password> ";
  const password = " replacement & <password> ";
  const user = await createUser({ username: "password-owner", name: "Fixture", email: "owner@example.invalid", password: oldPassword });
  const actor = { id: user.id, role: "user" };
  await assert.rejects(updateUser(user.id, { password }, actor), /Current password is incorrect/);
  await assert.rejects(updateUser(user.id, { password, currentPassword: "incorrect" }, actor), /Current password is incorrect/);
  assert.equal((await login(user.username, oldPassword)).id, user.id);
  await updateUser(user.id, { name: "Updated Fixture" }, actor);
  await updateUser(user.id, { password, currentPassword: oldPassword }, actor);
  assert.equal((await login(user.username, password)).id, user.id);
  await assert.rejects(login(user.username, oldPassword), /Invalid username\/email or password/);
  assert.notEqual((await User.findByPk(user.id)).password, password);
  const admin = await createUser({ username: "password-admin", name: "Admin Fixture", email: "admin@example.invalid", password: oldPassword, role: "admin" });
  await assert.rejects(updateUser(admin.id, { password }, { id: admin.id, role: "admin" }), /Current password is incorrect/);
  await updateUser(user.id, { password: "operator-reset" }, { id: admin.id, role: "admin" });
  assert.equal((await login(user.username, "operator-reset")).id, user.id);
  console.log("PostgreSQL password checks passed: old-password proof, unchanged control, password change/login, byte preservation, admin self-change, and authorized reset.");
} catch (error) {
  console.error("CHECK_FAILURE", error.name, error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
