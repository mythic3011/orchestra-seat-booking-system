import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, URL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const backendDirectory = fileURLToPath(new URL("../../", import.meta.url));

export const runDatabaseMigrations = async () => {
  const cli = require.resolve("sequelize-cli/lib/sequelize");
  const { stdout, stderr } = await execFileAsync(
    process.execPath,
    [cli, "db:migrate"],
    {
      cwd: backendDirectory,
    }
  );
  if (stdout) {
    process.stdout.write(stdout);
  }
  if (stderr) {
    process.stderr.write(stderr);
  }
};

// Keep the existing startup policy in one ordered, fail-fast pipeline.
export const initializeDatabase = async ({
  env,
  testConnection,
  syncDatabase,
  autoSetupDatabase,
  runMigrations = runDatabaseMigrations,
  log = console,
}) => {
  log.log("Connecting to database...");
  if (!(await testConnection())) {
    throw new Error("Failed to connect to database");
  }

  const environment = env.NODE_ENV || "development";
  if (env.DB_SYNC_FORCE === "true") {
    log.log("Force synchronizing database...");
    await syncDatabase(true);
  } else if (environment === "development") {
    log.log("Running migrations...");
    await runMigrations();
  }

  if (environment === "development" && (env.DB_AUTOSETUP || "true") === "true") {
    log.log("Checking database setup...");
    await autoSetupDatabase();
  }
};
