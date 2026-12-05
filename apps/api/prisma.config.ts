import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "prisma/config";

// Prisma 7 does not load .env itself. Load the repo's .env like `start` does;
// variables already in the environment take priority.
const envFile = resolve(__dirname, "../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Commands that connect to the database need DATABASE_URL. `prisma generate`
// does not, so it keeps working without one. Never print the URL.
if (process.argv.includes("migrate") && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set. Set it in the environment or in the repo's .env.");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
