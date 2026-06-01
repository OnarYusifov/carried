import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // emit a self-contained server bundle for the Docker image
  output: "standalone",
  // rank-tier icons come from valorant-api.com
  images: { remotePatterns: [{ protocol: "https", hostname: "media.valorant-api.com" }] },
};

export default nextConfig;
