import type { NextConfig } from "next";
import { APP_BASE_PATH } from "./src/lib/app-path";

const nextConfig: NextConfig = {
  basePath: APP_BASE_PATH,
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
