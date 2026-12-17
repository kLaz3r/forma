import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

for (const file of ["../../.env", ".env"]) {
  if (existsSync(file)) {
    try {
      process.loadEnvFile(file);
    } catch {
      // Variables may already be provided by the environment (CI).
    }
    break;
  }
}

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./src/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
  strict: true,
  verbose: false,
});
