import { jest } from "@jest/globals";
import { USER_ROLES, USER_STATUSES } from "#config/constants.js";

const mockAuthService = {
  login: jest.fn(),
  register: jest.fn(),
  getUserWithImage: jest.fn(),
};

await jest.unstable_mockModule("#services/authService.js", () => mockAuthService);
const { login, register, checkSession } = await import("../authController.js");

const user = { id: "user-1", role: USER_ROLES.USER, name: "Test account", status: USER_STATUSES.ACTIVE };
const response = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn() });

beforeEach(() => {
  jest.resetAllMocks();
  mockAuthService.login.mockResolvedValue(user);
  mockAuthService.register.mockResolvedValue(user);
  mockAuthService.getUserWithImage.mockResolvedValue(user);
});

it.each([
  ["login", login, 200],
  ["registration", register, 201],
])("starts a fresh session on successful %s", async (_action, handler, status) => {
  const freshSession = { save: jest.fn((callback) => callback()) };
  const previousSession = { regenerate: jest.fn((callback) => {
    req.session = freshSession;
    callback();
  }) };
  const req = { body: { username: "customer", password: "test-password" }, session: previousSession };
  const res = response();
  const next = jest.fn();

  await handler(req, res, next);

  expect(previousSession.regenerate).toHaveBeenCalledTimes(1);
  expect(previousSession.userId).toBeUndefined();
  expect(freshSession).toMatchObject({ userId: user.id, userRole: user.role });
  expect(freshSession.save).toHaveBeenCalledTimes(1);
  expect(res.status).toHaveBeenCalledWith(status);
  expect(next).not.toHaveBeenCalled();
});

it("reports established active sessions with their current user role", async () => {
  const res = response();
  await checkSession({ session: { userId: user.id } }, res, jest.fn());
  expect(res.json).toHaveBeenCalledWith({
    success: true,
    authenticated: true,
    user: expect.objectContaining({ id: user.id, role: user.role }),
  });
});

it("reports suspended accounts as signed out", async () => {
  mockAuthService.getUserWithImage.mockResolvedValue({ ...user, status: USER_STATUSES.SUSPENDED });
  const res = response();
  await checkSession({ session: { userId: user.id } }, res, jest.fn());
  expect(res.json).toHaveBeenCalledWith({ success: true, authenticated: false });
});
