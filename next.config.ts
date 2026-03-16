import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Enable React strict mode for better error detection
  reactStrictMode: true,
  // Optimize serverless functions for Vercel
  // External packages are bundled separately to reduce function size
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
};

export default nextConfig;
