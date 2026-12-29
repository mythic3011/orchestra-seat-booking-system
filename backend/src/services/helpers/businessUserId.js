import { QueryTypes } from "sequelize";
import { ConflictError } from "#utils/errors.js";

const nextBusinessUserId = async (sequelize, transaction) => {
  // Keep allocation and insertion in the same transaction across API workers.
  await sequelize.query(
    "SELECT pg_advisory_xact_lock(hashtext('orchestra:business-user-id'))",
    { transaction },
  );
  const row = await sequelize.query(
    `SELECT COALESCE(MAX(CASE WHEN "userId" ~ '^[0-9]+$' THEN "userId"::integer END), 0) + 1 AS next_id FROM users`,
    { type: QueryTypes.SELECT, plain: true, transaction },
  );
  if (!Number.isSafeInteger(Number(row.next_id)) || row.next_id < 1 || row.next_id > 999999) {
    throw new ConflictError("Business user ID range is exhausted", "USER_ID_EXHAUSTED");
  }
  return String(row.next_id).padStart(6, "0");
};

/**
 * Insert a user with a unique 6-digit business id.
 * Serializes the numeric allocator across workers; failed inserts roll back.
 * @param {typeof import("#models/User.js").default} User
 * @param {Object} fields
 */
export async function createWithBusinessUserId(User, fields) {
  return User.sequelize.transaction(async (transaction) => {
    const userId = await nextBusinessUserId(User.sequelize, transaction);
    return User.create({ ...fields, userId }, { transaction });
  });
}
