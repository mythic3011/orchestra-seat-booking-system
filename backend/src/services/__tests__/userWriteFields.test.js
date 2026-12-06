import { jest } from "@jest/globals";

const User = { create: jest.fn(), sequelize: { transaction: jest.fn() } };
const findEntityOrThrow = jest.fn();
const checkUniqueFields = jest.fn();
const hashPassword = jest.fn();
await jest.unstable_mockModule("#models/index.js", () => ({ User }));
await jest.unstable_mockModule("#utils/hash.js", () => ({ hashPassword, comparePassword: jest.fn() }));
await jest.unstable_mockModule("../helpers/entityHelpers.js", () => ({ findEntityOrThrow, checkUniqueFields }));
await jest.unstable_mockModule("#utils/fileCleanup.js", () => ({ deleteProfileImageFile: jest.fn() }));
const { createUser, updateUser } = await import("../userService.js");
const { assertUserWriteFields } = await import("../helpers/userWriteFields.js");
beforeEach(() => jest.clearAllMocks());

it.each(["id", "userId", "createdAt", "updatedAt", "lastLoginAt", "bookings", "unknownField"])
("rejects server-owned or unknown field %s for creation and every update actor", async (field) => {
  const updates = { name: "Fixture", [field]: "caller supplied" };
  const expected = { statusCode: 422, code: "INVALID_USER_FIELDS" };
  await expect(createUser(updates)).rejects.toMatchObject(expected);
  for (const actor of [{ id: "owner", role: "user" }, { id: "operator", role: "admin" }, {}]) {
    await expect(updateUser("owner", updates, actor)).rejects.toMatchObject(expected);
  }
  expect(findEntityOrThrow).not.toHaveBeenCalled();
  expect(checkUniqueFields).not.toHaveBeenCalled();
  expect(hashPassword).not.toHaveBeenCalled();
  expect(User.sequelize.transaction).not.toHaveBeenCalled();
  expect(User.create).not.toHaveBeenCalled();
  expect(updates[field]).toBe("caller supplied");
});

it.each([null, undefined, [], "name", 1])("rejects a non-object mutation payload: %p", (data) => {
  expect(() => assertUserWriteFields(data)).toThrow("User request contains unsupported fields");
});

it("accepts the documented account fields without mutating them", () => {
  const fields = Object.freeze({ username: "fixture", email: "fixture@example.invalid", password: " password ",
    title: "Dr", name: "Fixture", birthday: "2000-01-01", gender: "prefer_not_to_say", phone: "123",
    address: "Fixture address", profileImage: null, role: "user", status: "active" });
  expect(() => assertUserWriteFields(fields)).not.toThrow();
  expect(() => assertUserWriteFields({ ...fields, currentPassword: " proof " }, { update: true })).not.toThrow();
  expect(() => assertUserWriteFields({ ...fields, currentPassword: " proof " })).toThrow();
});
