import type { NextConfig } from "next";

const useStandalone =
  process.env.NEXT_OUTPUT_STANDALONE === "true" || process.platform !== "win32";
const pagesBasePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/debugmate-ai";

const nextConfig: NextConfig = {
  ...(process.env.NEXT_PUBLIC_PAGES === "true"
    ? {
        output: "export" as const,
        ...(pagesBasePath ? { basePath: pagesBasePath } : {}),
      }
    : useStandalone
      ? { output: "standalone" as const }
      : {}),
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
