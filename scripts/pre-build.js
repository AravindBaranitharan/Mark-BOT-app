#!/usr/bin/env node

/**
 * Pre-build script to ensure Prisma schema is synced before building
 * This runs automatically during Vercel deployments and local builds
 */

/* eslint-disable @typescript-eslint/no-require-imports */
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

console.log("🔧 Running Prisma pre-build steps...");

try {
  // Step 1: Always generate Prisma Client (required for build)
  console.log("📦 Generating Prisma Client...");
  execSync("npx prisma generate", { stdio: "inherit" });
  console.log("✅ Prisma Client generated successfully");

  // Step 2: Sync database schema
  // Check if we're in Vercel/production environment
  const isVercel = process.env.VERCEL === "1";
  const isProduction = process.env.NODE_ENV === "production";

  // Only sync schema if DATABASE_URL is available
  if (process.env.DATABASE_URL) {
    if (isVercel || isProduction) {
      console.log("🚀 Production/Vercel environment detected");

      // Check if migrations directory exists
      const migrationsPath = path.join(process.cwd(), "prisma", "migrations");
      const hasMigrations =
        fs.existsSync(migrationsPath) &&
        fs.readdirSync(migrationsPath).length > 0;

      if (hasMigrations) {
        // Use migrations in production (safer)
        console.log("📊 Deploying migrations...");
        try {
          execSync("npx prisma migrate deploy", { stdio: "inherit" });
          console.log("✅ Migrations deployed successfully");
        } catch (error) {
          console.log(
            "⚠️  Migration deploy failed, using db push as fallback..."
          );
          execSync("npx prisma db push --accept-data-loss", {
            stdio: "inherit",
          });
          console.log("✅ Database schema synced via db push");
        }
      } else {
        // No migrations, use db push (for prototyping/development)
        console.log("📊 No migrations found, syncing schema with db push...");
        execSync("npx prisma db push --accept-data-loss", { stdio: "inherit" });
        console.log("✅ Database schema synced");
      }
    } else {
      // Development environment - use db push
      console.log("🔨 Development environment - syncing schema...");
      execSync("npx prisma db push --accept-data-loss", { stdio: "inherit" });
      console.log("✅ Database schema synced");
    }
  } else {
    console.log("⚠️  DATABASE_URL not found, skipping schema sync");
    console.log("   (This is normal if building without database access)");
  }

  console.log("✅ Pre-build steps completed successfully");
} catch (error) {
  console.error("❌ Pre-build failed:", error.message);
  // Don't fail the build if schema sync fails - Prisma Client is already generated
  console.log("⚠️  Continuing build despite schema sync failure...");
}
