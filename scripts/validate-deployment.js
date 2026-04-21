#!/usr/bin/env node

/**
 * Pre-deployment Validation Script
 * 
 * This script validates the project configuration before deploying to Vercel.
 * Run this script before deploying to catch common issues early.
 * 
 * Usage: node scripts/validate-deployment.js
 */

const fs = require("fs");
const path = require("path");

// Color codes for terminal output
const colors = {
  reset: "\x1b[0m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
};

function log(message, color = "reset") {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function error(message) {
  log(`❌ ${message}`, "red");
}

function success(message) {
  log(`✅ ${message}`, "green");
}

function warning(message) {
  log(`⚠️  ${message}`, "yellow");
}

function info(message) {
  log(`ℹ️  ${message}`, "blue");
}

// Validation results
const results = {
  errors: [],
  warnings: [],
  successes: [],
};

// Check if file exists
function fileExists(filePath) {
  return fs.existsSync(path.join(process.cwd(), filePath));
}

// Check if file contains string
function fileContains(filePath, searchString) {
  try {
    const content = fs.readFileSync(path.join(process.cwd(), filePath), "utf8");
    return content.includes(searchString);
  } catch (err) {
    return false;
  }
}

// Read JSON file
function readJson(filePath) {
  try {
    const content = fs.readFileSync(path.join(process.cwd(), filePath), "utf8");
    return JSON.parse(content);
  } catch (err) {
    return null;
  }
}

// Validation checks
function validatePackageJson() {
  info("Checking package.json...");
  
  const packageJson = readJson("package.json");
  if (!packageJson) {
    results.errors.push("package.json not found");
    return;
  }

  // Check for postinstall script
  if (!packageJson.scripts?.postinstall) {
    results.errors.push("postinstall script not found in package.json");
  } else {
    if (packageJson.scripts.postinstall.includes("prisma generate")) {
      results.successes.push("postinstall script includes prisma generate");
    } else {
      results.errors.push("postinstall script should include 'prisma generate'");
    }
  }

  // Check for build script
  if (!packageJson.scripts?.build) {
    results.errors.push("build script not found in package.json");
  } else {
    if (
      packageJson.scripts.build.includes("prisma generate") ||
      packageJson.scripts.prebuild?.includes("pre-build")
    ) {
      results.successes.push("build pipeline includes prisma generate");
    } else {
      results.warnings.push("build script should include 'prisma generate' for safety");
    }
  }

  // Check for Prisma in dependencies
  if (!packageJson.dependencies?.prisma) {
    results.errors.push("prisma not found in dependencies (should be in dependencies, not devDependencies)");
  } else {
    results.successes.push("prisma is in dependencies");
  }

  // Check for @prisma/client in dependencies
  if (!packageJson.dependencies?.["@prisma/client"]) {
    results.errors.push("@prisma/client not found in dependencies");
  } else {
    results.successes.push("@prisma/client is in dependencies");
  }
}

function validateVercelJson() {
  info("Checking vercel.json...");
  
  if (!fileExists("vercel.json")) {
    results.warnings.push("vercel.json not found (optional but recommended)");
    return;
  }

  const vercelJson = readJson("vercel.json");
  if (!vercelJson) {
    results.errors.push("vercel.json exists but is invalid JSON");
    return;
  }

  // Check for framework
  if (vercelJson.framework === "nextjs") {
    results.successes.push("vercel.json specifies Next.js framework");
  } else {
    results.warnings.push("vercel.json should specify framework: 'nextjs'");
  }

  // Check for functions configuration
  if (vercelJson.functions) {
    results.successes.push("vercel.json includes functions configuration");
  } else {
    results.warnings.push("vercel.json should include functions configuration for timeout settings");
  }
}

function validateNextConfig() {
  info("Checking next.config.ts...");
  
  if (!fileExists("next.config.ts") && !fileExists("next.config.js")) {
    results.warnings.push("next.config.ts not found (optional but recommended)");
    return;
  }

  const configFile = fileExists("next.config.ts") ? "next.config.ts" : "next.config.js";
  
  // Check for Prisma external package configuration
  if (
    fileContains(configFile, "serverExternalPackages") ||
    fileContains(configFile, "serverComponentsExternalPackages")
  ) {
    results.successes.push("next.config.ts includes Prisma server external package configuration");
  } else {
    results.warnings.push("next.config.ts should include serverComponentsExternalPackages for Prisma");
  }
}

function validatePrismaSchema() {
  info("Checking prisma/schema.prisma...");
  
  if (!fileExists("prisma/schema.prisma")) {
    results.errors.push("prisma/schema.prisma not found");
    return;
  }

  // Check for DATABASE_URL in schema
  if (fileContains("prisma/schema.prisma", "DATABASE_URL")) {
    results.successes.push("prisma/schema.prisma references DATABASE_URL");
  } else {
    results.errors.push("prisma/schema.prisma should reference DATABASE_URL");
  }

  // Check for generator client
  if (fileContains("prisma/schema.prisma", "generator client")) {
    results.successes.push("prisma/schema.prisma includes generator client");
  } else {
    results.errors.push("prisma/schema.prisma should include generator client");
  }
}

function validateGitIgnore() {
  info("Checking .gitignore...");
  
  if (!fileExists(".gitignore")) {
    results.warnings.push(".gitignore not found");
    return;
  }

  // Check for .env in gitignore
  if (fileContains(".gitignore", ".env")) {
    results.successes.push(".gitignore includes .env files");
  } else {
    results.errors.push(".gitignore should include .env files to prevent committing secrets");
  }

  // Check for node_modules in gitignore
  if (fileContains(".gitignore", "node_modules")) {
    results.successes.push(".gitignore includes node_modules");
  } else {
    results.warnings.push(".gitignore should include node_modules");
  }

  // Check for .next in gitignore
  if (fileContains(".gitignore", ".next")) {
    results.successes.push(".gitignore includes .next");
  } else {
    results.warnings.push(".gitignore should include .next");
  }
}

function validateAuthConfig() {
  info("Checking auth configuration...");
  
  if (!fileExists("src/lib/auth/config.ts")) {
    results.errors.push("src/lib/auth/config.ts not found");
    return;
  }

  // Check for NEXTAUTH_SECRET
  if (fileContains("src/lib/auth/config.ts", "NEXTAUTH_SECRET")) {
    results.successes.push("auth config references NEXTAUTH_SECRET");
  } else {
    results.errors.push("auth config should reference NEXTAUTH_SECRET");
  }

  // Check for trustHost
  if (fileContains("src/lib/auth/config.ts", "trustHost")) {
    results.successes.push("auth config includes trustHost (required for Vercel)");
  } else {
    results.warnings.push("auth config should include trustHost for Vercel deployments");
  }
}

function validateMiddleware() {
  info("Checking middleware.ts...");
  
  if (!fileExists("middleware.ts")) {
    results.warnings.push("middleware.ts not found (optional but recommended)");
    return;
  }

  // Check for API auth routes exclusion
  if (fileContains("middleware.ts", "/api/auth")) {
    results.successes.push("middleware excludes /api/auth routes");
  } else {
    results.warnings.push("middleware should exclude /api/auth routes");
  }
}

function validateEnvironmentVariables() {
  info("Checking environment variables...");
  
  // Check for .env.example or documentation
  if (fileExists("ENV_TEMPLATE.md") || fileExists(".env.example")) {
    results.successes.push("Environment variable template found");
  } else {
    results.warnings.push("Environment variable template not found (recommended)");
  }
}

// Main validation function
function main() {
  log("\n🚀 Pre-Deployment Validation\n", "blue");
  log("=" .repeat(50), "blue");
  
  // Run all validations
  validatePackageJson();
  validateVercelJson();
  validateNextConfig();
  validatePrismaSchema();
  validateGitIgnore();
  validateAuthConfig();
  validateMiddleware();
  validateEnvironmentVariables();
  
  // Print results
  log("\n" + "=".repeat(50), "blue");
  log("\n📊 Validation Results\n", "blue");
  
  // Print successes
  if (results.successes.length > 0) {
    log("\n✅ Successes:", "green");
    results.successes.forEach((msg) => success(msg));
  }
  
  // Print warnings
  if (results.warnings.length > 0) {
    log("\n⚠️  Warnings:", "yellow");
    results.warnings.forEach((msg) => warning(msg));
  }
  
  // Print errors
  if (results.errors.length > 0) {
    log("\n❌ Errors:", "red");
    results.errors.forEach((msg) => error(msg));
  }
  
  // Summary
  log("\n" + "=".repeat(50), "blue");
  log("\n📋 Summary:", "blue");
  log(`   Successes: ${results.successes.length}`, "green");
  log(`   Warnings: ${results.warnings.length}`, "yellow");
  log(`   Errors: ${results.errors.length}`, "red");
  
  // Exit code
  if (results.errors.length > 0) {
    log("\n❌ Validation failed! Please fix errors before deploying.", "red");
    process.exit(1);
  } else if (results.warnings.length > 0) {
    log("\n⚠️  Validation passed with warnings. Review warnings before deploying.", "yellow");
    process.exit(0);
  } else {
    log("\n✅ Validation passed! Ready to deploy.", "green");
    process.exit(0);
  }
}

// Run validation
main();

