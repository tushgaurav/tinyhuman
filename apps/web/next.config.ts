import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  devIndicators: false,
  transpilePackages: ["@tinyhuman/generation"],
  turbopack: { root: path.resolve(__dirname, "../..") },
};

export default config;
