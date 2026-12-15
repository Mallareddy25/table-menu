import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  devIndicators: false,
  allowedDevOrigins: ["mallareddys-macbook-air.local"],
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
