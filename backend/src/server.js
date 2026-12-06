import env from "./config/env.js";
import app from "./app.js";
import logger from "./config/logger.js";
import { pruneSecurityState } from "./config/securityStore.js";
import sequelize, { testConnection, syncDatabase } from "./config/database.js";
import { autoSetupDatabase } from "./db/autoSetup.js";
import EnvironmentValidator from "./config/EnvironmentValidator.js";
import { initializeDatabase } from "./bootstrap/initializeDatabase.js";

const validator = new EnvironmentValidator();
const validationResult = validator.validate();

if (!validationResult.valid) {
  console.error("\n❌ Environment validation failed:\n");
  validationResult.errors.forEach((error) => {
    console.error(`  - ${error}`);
  });
  console.error("\nPlease check your .env file and ensure all required variables are set.");
  console.error("See backend/ENV_SETUP.md for configuration guide.\n");
  process.exit(1);
}

if (validationResult.warnings.length > 0) {
  console.warn("\n⚠️  Environment warnings:\n");
  validationResult.warnings.forEach((warning) => {
    console.warn(`  - ${warning}`);
  });
  console.warn("");
}

console.log("✓ Environment validation passed");

const PORT = env.PORT || 3000;
const NODE_ENV = env.NODE_ENV || "development";

const startServer = async () => {
  try {
    await initializeDatabase({ env, testConnection, syncDatabase, autoSetupDatabase });

    if (NODE_ENV === "production") {
      await sequelize.query(`
        SELECT 1 FROM app_sessions, app_rate_limits, admin_mfa, security_audit_events LIMIT 0
      `);
    }

    const securityCleanup = NODE_ENV === "production" ? setInterval(() => {
      pruneSecurityState().catch(() => logger.error("Could not prune expired security state"));
    }, 60_000).unref() : null;

    const server = app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
      console.log(`Environment: ${NODE_ENV}`);
      console.log(`API: http://localhost:${PORT}/api`);
      console.log(`Auth: http://localhost:${PORT}/api/auth`);
      console.log("Ready to accept requests");
    });

    const gracefulShutdown = async (signal) => {
      console.log(`${signal} received. Closing server gracefully...`);

      clearInterval(securityCleanup);
      server.close(async () => {
        console.log("HTTP server closed");

        try {
          await sequelize.close();
          console.log("Database connection closed");
          process.exit(0);
        } catch (error) {
          console.error("Error closing database:", error);
          process.exit(1);
        }
      });

      setTimeout(() => {
        console.error("Forcefully shutting down");
        process.exit(1);
      }, 10000);
    };

    process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
    process.on("SIGINT", () => gracefulShutdown("SIGINT"));
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

startServer();
