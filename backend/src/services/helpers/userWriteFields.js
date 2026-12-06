import { ValidationError } from "#utils/errors.js";

// Account identity and lifecycle timestamps are owned by the server.
const accountFields = new Set([
  "username", "email", "password", "title", "name", "birthday", "gender",
  "phone", "address", "profileImage", "role", "status",
]);

export function assertUserWriteFields(data, { update = false } = {}) {
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      Object.keys(data).some((field) => !accountFields.has(field) && !(update && field === "currentPassword"))) {
    throw new ValidationError("User request contains unsupported fields", [], "INVALID_USER_FIELDS");
  }
}
