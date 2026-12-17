import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: [
    "@forma/canvas-core",
    "@forma/collaboration",
    "@forma/db",
    "@forma/shared",
  ],
  serverExternalPackages: ["pg", "konva", "sharp"],
};

export default nextConfig;
