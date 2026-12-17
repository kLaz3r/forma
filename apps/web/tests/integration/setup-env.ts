import { existsSync } from "node:fs";

// Load the repository .env, then force every server module onto the test DB.
for (const file of [".env", "../../.env"]) {
  if (existsSync(file)) {
    try {
      process.loadEnvFile(file);
    } catch {
      // already loaded
    }
    break;
  }
}

if (!process.env.TEST_DATABASE_URL) {
  throw new Error("TEST_DATABASE_URL must be set to run integration tests.");
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.BETTER_AUTH_URL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
process.env.COLLAB_JWT_SECRET =
  process.env.COLLAB_JWT_SECRET ?? "integration-test-collab-secret-0123456789";
process.env.BETTER_AUTH_SECRET =
  process.env.BETTER_AUTH_SECRET ?? "integration-test-auth-secret-0123456789";

// Better Auth throttling is exercised separately; keep DB-backed tests deterministic.
process.env.FORMA_DISABLE_AUTH_RATE_LIMIT = "1";
