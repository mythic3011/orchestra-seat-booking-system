import { beforeEach, expect, it, jest } from "@jest/globals";

const transaction = { LOCK: { UPDATE: "UPDATE" } };
const User = { count: jest.fn(), findAll: jest.fn(), sequelize: { transaction: async (fn) => fn(transaction) } };
const findEntityOrThrow = jest.fn();
const comparePassword = jest.fn();
const hashPassword = jest.fn(async (value) => `hashed:${value}`);
await jest.unstable_mockModule("#models/index.js", () => ({ User }));
await jest.unstable_mockModule("#utils/hash.js", () => ({ hashPassword, comparePassword }));
await jest.unstable_mockModule("../helpers/entityHelpers.js", () => ({ findEntityOrThrow, checkUniqueFields: jest.fn() }));
await jest.unstable_mockModule("#utils/fileCleanup.js", () => ({ deleteProfileImageFile: jest.fn() }));
const { updateUser } = await import("../userService.js");
let user;
beforeEach(() => {
  jest.clearAllMocks();
  user = { id: "owner", password: "stored-hash", profileImage: null, role: "user", status: "active",
    update: jest.fn(), toSafeObject: () => ({ id: "owner" }) };
  findEntityOrThrow.mockResolvedValue(user);
  comparePassword.mockResolvedValue(true);
});

it.each([undefined, "wrong"])("rejects an owner's change without valid current password: %s", async (currentPassword) => {
  comparePassword.mockResolvedValue(false);
  await expect(updateUser("owner", { password: "new", currentPassword }, { id: "owner", role: "user" }))
    .rejects.toMatchObject({ statusCode: 403 });
  expect(user.update).not.toHaveBeenCalled();
  expect(hashPassword).not.toHaveBeenCalled();
});

it.each(["user", "admin"])("checks the old password for self changes by a %s", async (role) => {
  await updateUser("owner", { password: " new & <password> ", currentPassword: " old & <password> " }, { id: "owner", role });
  expect(comparePassword).toHaveBeenCalledWith(" old & <password> ", "stored-hash");
  expect(hashPassword).toHaveBeenCalledTimes(1);
  expect(hashPassword).toHaveBeenCalledWith(" new & <password> ");
  expect(user.update.mock.calls[0][0]).toEqual({ password: "hashed: new & <password> " });
});

it("allows an administrator to reset another account without its old password", async () => {
  await updateUser("owner", { password: "reset" }, { id: "administrator", role: "admin" });
  expect(comparePassword).not.toHaveBeenCalled();
  expect(user.update.mock.calls[0][0]).toEqual({ password: "hashed:reset" });
});

it("requires current password proof when the administrator identity is missing", async () => {
  await expect(updateUser("owner", { password: "reset" }, { role: "admin" }))
    .rejects.toMatchObject({ statusCode: 403 });
  expect(user.update).not.toHaveBeenCalled();
});
