import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: ["mallareddys-macbook-air.local"],
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
