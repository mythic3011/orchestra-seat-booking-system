import { beforeEach, expect, it, jest } from "@jest/globals";
import { createWithBusinessUserId } from "../businessUserId.js";

const transaction = {};
const query = jest.fn();
const User = { create: jest.fn(), sequelize: { query, transaction: async (fn) => fn(transaction) } };

beforeEach(() => {
  jest.clearAllMocks();
  query.mockResolvedValue({ next_id: 42 });
  User.create.mockResolvedValue({ userId: "000042" });
});

it("locks the allocator before reading its high-water mark and inserts in that transaction", async () => {
  await expect(createWithBusinessUserId(User, { name: "Ada", userId: "override" })).resolves.toEqual({ userId: "000042" });
  expect(query.mock.calls[0]).toEqual([expect.stringContaining("pg_advisory_xact_lock"), { transaction }]);
  expect(query.mock.calls[1][1]).toMatchObject({ plain: true, transaction });
  expect(User.create).toHaveBeenCalledWith({ name: "Ada", userId: "000042" }, { transaction });
});

it.each([1000000, 0, "NaN"])("fails explicitly without inserting outside the six digit range: %s", async (next_id) => {
  query.mockResolvedValue({ next_id });
  await expect(createWithBusinessUserId(User, {})).rejects.toMatchObject({ statusCode: 409, code: "USER_ID_EXHAUSTED" });
  expect(User.create).not.toHaveBeenCalled();
});

it("does not retry unrelated uniqueness or insertion failures", async () => {
  const error = Object.assign(new Error("Email already registered"), { name: "SequelizeUniqueConstraintError" });
  User.create.mockRejectedValueOnce(error);
  await expect(createWithBusinessUserId(User, {})).rejects.toBe(error);
  expect(User.create).toHaveBeenCalledTimes(1);
});
