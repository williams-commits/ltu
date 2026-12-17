import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "coin-images.coingecko.com", pathname: "/coins/images/**" },
      { protocol: "https", hostname: "assets.coingecko.com", pathname: "/coins/images/**" },
      { protocol: "https", hostname: "cryptologos.cc", pathname: "/logos/**" },
      { protocol: "https", hostname: "cdn.jsdelivr.net", pathname: "/npm/**" },
      { protocol: "https", hostname: "www.google.com", pathname: "/s2/**" },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
