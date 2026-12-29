import { jest } from "@jest/globals";

const mockFindByPk = jest.fn();

await jest.unstable_mockModule("#models/index.js", () => ({
  User: { findByPk: mockFindByPk },
}));

const { isAuthenticated, isAdmin, isOwnerOrAdminByParam, optionalAuth } = await import("../../middleware/auth.js");
const { USER_ROLES, USER_STATUSES } = await import("#config/constants.js");
const { UnauthorizedError, ForbiddenError } = await import("#utils/errors.js");

describe("session authorization", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("uses current active account role for an existing session", async () => {
    const req = {
      session: { userId: "user-1", userRole: USER_ROLES.ADMIN, userName: "Old name" },
    };
    const user = { id: "user-1", role: USER_ROLES.USER, status: USER_STATUSES.ACTIVE, name: "Ada" };
    const next = jest.fn();
    mockFindByPk.mockResolvedValue(user);

    await expect(isAdmin(req, {}, next)).rejects.toBeInstanceOf(ForbiddenError);
    expect(req.session.userRole).toBe(USER_ROLES.USER);
    expect(req.session.userName).toBe("Ada");
    expect(next).not.toHaveBeenCalled();
  });

  it("allows active users through authenticated routes", async () => {
    const req = { session: { userId: "user-1", userRole: USER_ROLES.USER } };
    const next = jest.fn();
    mockFindByPk.mockResolvedValue({
      id: "user-1", role: USER_ROLES.USER, status: USER_STATUSES.ACTIVE, name: "Ada",
    });

    await isAuthenticated(req, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("reads only authorization fields once when middleware is stacked", async () => {
    const req = { session: { userId: "user-1" } };
    const next = jest.fn();
    mockFindByPk.mockResolvedValue({
      id: "user-1", role: USER_ROLES.ADMIN, status: USER_STATUSES.ACTIVE, name: "Ada",
    });

    await isAuthenticated(req, {}, next);
    await isAdmin(req, {}, next);
    expect(mockFindByPk).toHaveBeenCalledTimes(1);
    expect(mockFindByPk).toHaveBeenCalledWith("user-1", {
      attributes: ["id", "name", "role", "status"],
    });
    expect(next).toHaveBeenCalledTimes(2);
  });

  it("rejects sessions for accounts that are no longer active", async () => {
    const req = { session: { userId: "user-1", userRole: USER_ROLES.ADMIN } };
    mockFindByPk.mockResolvedValue({
      id: "user-1", role: USER_ROLES.ADMIN, status: USER_STATUSES.SUSPENDED,
    });

    await expect(isAuthenticated(req, {}, jest.fn())).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("allows public requests with a stale session", async () => {
    mockFindByPk.mockResolvedValue(null);
    const next = jest.fn();
    const req = { session: { userId: "removed-user", userRole: "admin", userName: "Removed", mfaVersion: "old" } };
    await optionalAuth(req, {}, next);
    expect(req.session).toEqual({});
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("refreshes public-request privileges after an administrator is demoted", async () => {
    const req = { session: { userId: "user-1", userRole: USER_ROLES.ADMIN } };
    mockFindByPk.mockResolvedValue({ id: "user-1", role: USER_ROLES.USER, status: USER_STATUSES.ACTIVE, name: "Ada" });
    await optionalAuth(req, {}, jest.fn());
    expect(req.session.userRole).toBe(USER_ROLES.USER);
  });

  it("does not query accounts for anonymous public requests", async () => {
    const next = jest.fn();
    await optionalAuth({}, {}, next);
    expect(mockFindByPk).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("propagates database failures during optional authentication", async () => {
    const failure = new Error("Database unavailable");
    mockFindByPk.mockRejectedValue(failure);
    const next = jest.fn();
    await expect(optionalAuth({ session: { userId: "user-1" } }, {}, next)).rejects.toBe(failure);
    expect(next).not.toHaveBeenCalled();
  });

  it("checks ownership against the current account identity and role", async () => {
    const req = {
      session: { userId: "user-1", userRole: USER_ROLES.ADMIN },
      params: { id: "user-2" },
    };
    const next = jest.fn();
    mockFindByPk.mockResolvedValue({
      id: "user-1", role: USER_ROLES.USER, status: USER_STATUSES.ACTIVE,
    });

    await expect(isOwnerOrAdminByParam(req, {}, next)).rejects.toBeInstanceOf(ForbiddenError);
    expect(next).not.toHaveBeenCalled();
  });
});
