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
  const before = (await User.findByPk(user.id)).toJSON();
  for (const field of ["id", "userId", "createdAt", "updatedAt", "lastLoginAt", "bookings", "unknownField"]) {
    for (const role of ["user", "admin"]) {
      await assert.rejects(updateUser(user.id, { name: "Must not persist", [field]: "caller supplied" },
        { id: role === "admin" ? admin.id : user.id, role }), { code: "INVALID_USER_FIELDS" });
    }
    await assert.rejects(createUser({ username: "rejected-fields", name: "Must not persist", email: "rejected@example.invalid",
      password: "fixture-password", [field]: "caller supplied" }), { code: "INVALID_USER_FIELDS" });
  }
  assert.deepEqual((await User.findByPk(user.id)).toJSON(), before);
  assert.equal(await User.count({ where: { username: "rejected-fields" } }), 0);
  await updateUser(user.id, { title: "Dr", address: "Fixture address", phone: "123", gender: "prefer_not_to_say" }, actor);
  await updateUser(user.id, { status: "suspended" }, { id: admin.id, role: "admin" });
  assert.equal((await User.findByPk(user.id)).status, "suspended");
  await updateUser(user.id, { status: "active" }, { id: admin.id, role: "admin" });
  assert.equal((await login(user.username, "operator-reset")).id, user.id);
  console.log("PostgreSQL password checks passed: old-password proof, unchanged control, password change/login, byte preservation, admin self-change, and authorized reset.");
  console.log("PostgreSQL account field checks passed: rejected create/owner/admin metadata writes, no partial mutations, allowed profile fields, and admin status controls.");
} catch (error) {
  console.error("CHECK_FAILURE", error.name, error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
