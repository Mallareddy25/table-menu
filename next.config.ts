import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  // A CLI build on macOS must also ship the native Linux runtime bindings.
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/argon2/prebuilds/linux-{x64,arm64}/*.node",
      "./node_modules/@img/sharp-linux-{x64,arm64}/**/*",
      "./node_modules/@img/sharp-libvips-linux-{x64,arm64}/**/*",
    ],
  },
  devIndicators: false,
  allowedDevOrigins: ["mallareddys-macbook-air.local"],
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
