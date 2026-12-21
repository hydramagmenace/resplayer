import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@resplayer/shared", "@resplayer/database"],
  serverExternalPackages: ["@prisma/client", "prisma"],
  poweredByHeader: false,
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/api/v1/preview/runtime": ["./runtime/resplayer.user.js"],
  },
};

export default nextConfig;
