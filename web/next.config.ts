import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // DEP-03: a self-contained server for a small Docker image
  output: "standalone",
  poweredByHeader: false,
};

export default nextConfig;
