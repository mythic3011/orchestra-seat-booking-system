import { beforeEach, expect, it, vi } from "vitest";

const { update, storage } = vi.hoisted(() => ({
  update: vi.fn(), storage: { getUser: vi.fn(), setUser: vi.fn() },
}));
vi.mock("../apiClient.js", () => ({ userAPI: { update }, bookingAPI: {}, handleApiError: vi.fn() }));
vi.mock("../storageService.js", () => ({ storage }));
const { userService } = await import("../userService.js");

beforeEach(() => {
  vi.clearAllMocks();
  update.mockResolvedValue({ success: true });
  storage.getUser.mockReturnValue({ id: "owner", name: "Ada" });
});

it("sends password bytes to the server once and preserves the current password proof", async () => {
  const updates = { password: " new & <password> ", currentPassword: " old & <password> ", email: "ADA@example.invalid" };
  const original = { ...updates };
  await expect(userService.updateUserProfile("owner", updates)).resolves.toEqual({ success: true });
  expect(update).toHaveBeenCalledExactlyOnceWith("owner", { ...original, email: "ada@example.invalid" });
  expect(updates).toEqual(original);
  expect(storage.setUser.mock.calls[0][0]).not.toHaveProperty("password");
  expect(storage.setUser.mock.calls[0][0]).not.toHaveProperty("currentPassword");
});

it("does not update cached profile state when the server rejects a password change", async () => {
  update.mockRejectedValue(new Error("Current password is incorrect"));
  await expect(userService.updateUserProfile("owner", { password: "new", currentPassword: "wrong" }))
    .resolves.toEqual({ success: false, error: "Current password is incorrect" });
  expect(storage.setUser).not.toHaveBeenCalled();
});
