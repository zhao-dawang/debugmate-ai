import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: "/debugmate-ai",
  output: "export",
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
