import { USER_ROLES, USER_STATUSES } from "#config/constants.js";
import { User } from "#models/index.js";
import { UnauthorizedError, ForbiddenError } from "#utils/errors.js";

const activeSessionUser = Symbol("activeSessionUser");

const getActiveSessionUser = async (req) => {
  if (req[activeSessionUser]) {
    return req[activeSessionUser];
  }
  if (!req.session || !req.session.userId) {
    throw new UnauthorizedError("Authentication required. Please login.");
  }

  const user = await User.findByPk(req.session.userId, {
    attributes: ["id", "name", "role", "status"],
  });
  if (!user || user.status !== USER_STATUSES.ACTIVE) {
    throw new UnauthorizedError("Authentication required. Please login.");
  }

  // Account role and status changes take effect on the next request, even for
  // sessions created before the change.
  req.session.userRole = user.role;
  req.session.userName = user.name;
  req[activeSessionUser] = user;
  return user;
};

export const isAuthenticated = async (req, res, next) => {
  await getActiveSessionUser(req);
  return next();
};

export const isAdmin = async (req, res, next) => {
  const user = await getActiveSessionUser(req);
  if (user.role !== USER_ROLES.ADMIN) {
    throw new ForbiddenError("Admin access required.");
  }

  return next();
};

export const isOwnerOrAdmin = (resourceUserId) => async (req, res, next) => {
  const user = await getActiveSessionUser(req);
  const currentUserId = user.id;
  const currentUserRole = user.role;

  if (currentUserRole === USER_ROLES.ADMIN || currentUserId === resourceUserId) {
    return next();
  }

  throw new ForbiddenError("You do not have permission to access this resource.");
};

export const isOwnerOrAdminByParam = async (req, res, next) => {
  const user = await getActiveSessionUser(req);
  const currentUserId = user.id;
  const currentUserRole = user.role;
  const targetUserId = req.params.id;

  if (currentUserRole === USER_ROLES.ADMIN || currentUserId === targetUserId) {
    return next();
  }

  throw new ForbiddenError("You do not have permission to access this resource.");
};

export const optionalAuth = async (req, res, next) => {
  if (!req.session?.userId) {
    return next();
  }
  try {
    await getActiveSessionUser(req);
  } catch (error) {
    if (!(error instanceof UnauthorizedError)) {
      throw error;
    }
    // Public handlers must not reuse privileges from a stale account session.
    delete req.session.userId;
    delete req.session.userRole;
    delete req.session.userName;
    delete req.session.mfaVersion;
  }
  return next();
};
