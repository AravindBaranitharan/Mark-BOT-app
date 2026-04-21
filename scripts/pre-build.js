#!/usr/bin/env node

/**
 * Pre-build script to ensure Prisma Client exists before building.
 * Production deployments apply migrations only; they never fall back to
 * db push --accept-data-loss.
 */

/* eslint-disable @typescript-eslint/no-require-imports */
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

console.log("Running Prisma pre-build steps...");

try {
  console.log("Generating Prisma Client...");
  execSync("npx prisma generate", { stdio: "inherit" });
  console.log("Prisma Client generated successfully");

  const isVercel = process.env.VERCEL === "1";
  const isProduction = process.env.NODE_ENV === "production";

  if (process.env.DATABASE_URL) {
    if (isVercel || isProduction) {
      console.log("Production/Vercel environment detected");

      const migrationsPath = path.join(process.cwd(), "prisma", "migrations");
      const hasMigrations =
        fs.existsSync(migrationsPath) &&
        fs.readdirSync(migrationsPath).length > 0;

      if (!hasMigrations) {
        throw new Error(
          "Production database migrations are missing. Refusing to run db push --accept-data-loss in production."
        );
      }

      console.log("Deploying migrations...");
      execSync("npx prisma migrate deploy", { stdio: "inherit" });
      console.log("Migrations deployed successfully");
    } else {
      console.log("Development environment - syncing schema...");
      execSync("npx prisma db push --accept-data-loss", { stdio: "inherit" });
      console.log("Database schema synced");
    }
  } else {
    console.log("DATABASE_URL not found, skipping schema sync");
    console.log("This is normal if building without database access");
  }

  console.log("Pre-build steps completed successfully");
} catch (error) {
  console.error("Pre-build failed:", error.message);
  process.exit(1);
}
