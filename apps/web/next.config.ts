import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  devIndicators: false,
  transpilePackages: ["@tinyhuman/generation"],
  outputFileTracingIncludes: { "/api/fdm": ["./scripts/prepare_fdm.py"] },
  turbopack: { root: path.resolve(__dirname, "../..") },
};

export default config;
