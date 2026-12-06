import { jest } from "@jest/globals";
import { initializeDatabase } from "../initializeDatabase.js";

const harness = (env = {}) => ({
  env,
  testConnection: jest.fn().mockResolvedValue(true),
  syncDatabase: jest.fn().mockResolvedValue(undefined),
  autoSetupDatabase: jest.fn().mockResolvedValue(true),
  runMigrations: jest.fn().mockResolvedValue(undefined),
  log: { log: jest.fn() },
});

describe("database startup pipeline", () => {
  it("connects, migrates, then seeds in development", async () => {
    const deps = harness();
    await initializeDatabase(deps);
    const order = [deps.testConnection, deps.runMigrations, deps.autoSetupDatabase].map(
      (fn) => fn.mock.invocationCallOrder[0]
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(deps.syncDatabase).not.toHaveBeenCalled();
  });

  it.each(["connection", "migration", "seed"])(
    "propagates %s failure",
    async (phase) => {
      const deps = harness();
      const error = new Error("phase failed");
      if (phase === "connection") {deps.testConnection.mockResolvedValue(false);}
      if (phase === "migration") {deps.runMigrations.mockRejectedValue(error);}
      if (phase === "seed") {deps.autoSetupDatabase.mockRejectedValue(error);}
      await expect(initializeDatabase(deps)).rejects.toThrow();
      if (["connection", "migration"].includes(phase)) {
        expect(deps.autoSetupDatabase).not.toHaveBeenCalled();
      }
    }
  );

  it("does not automatically migrate, sync, or seed production", async () => {
    const deps = harness({ NODE_ENV: "production" });
    await initializeDatabase(deps);
    expect(deps.runMigrations).not.toHaveBeenCalled();
    expect(deps.autoSetupDatabase).not.toHaveBeenCalled();
    expect(deps.syncDatabase).not.toHaveBeenCalled();
  });

  it("honors explicit force-sync and disabled auto-setup", async () => {
    const deps = harness({ DB_SYNC_FORCE: "true", DB_AUTOSETUP: "false" });
    await initializeDatabase(deps);
    expect(deps.syncDatabase).toHaveBeenCalledWith(true);
    expect(deps.runMigrations).not.toHaveBeenCalled();
    expect(deps.autoSetupDatabase).not.toHaveBeenCalled();
  });
});
