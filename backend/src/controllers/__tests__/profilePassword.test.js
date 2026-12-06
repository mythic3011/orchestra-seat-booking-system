import { expect, it, jest } from "@jest/globals";
const updateUser = jest.fn().mockResolvedValue({ id: "session-owner" });
await jest.unstable_mockModule("#services/userService.js", () => ({ updateUser }));
const controller = await import("../userController.js");

it("passes the server session actor ID and role for password policy checks", async () => {
  const req = { params: { id: "session-owner" }, session: { userId: "session-owner", userRole: "admin" },
    body: { password: "new", actor: { id: "another-admin" } } };
  const res = { json: jest.fn() };
  const next = jest.fn();
  await controller.updateUser(req, res, next);
  expect(updateUser).toHaveBeenCalledWith("session-owner", req.body, { id: "session-owner", role: "admin" });
  expect(next).not.toHaveBeenCalled();
});
