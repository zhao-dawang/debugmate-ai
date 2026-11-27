import type { NextConfig } from "next";

const useStandalone =
  process.env.NEXT_OUTPUT_STANDALONE === "true" || process.platform !== "win32";

const nextConfig: NextConfig = {
  ...(useStandalone ? { output: "standalone" as const } : {}),
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
