import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Never package the local database or its encryption key with a deployment.
  outputFileTracingExcludes: { "/*": ["./data/**/*"] },
  // The saved build cache can keep old Tailwind styles after an update.
  experimental: { turbopackFileSystemCacheForBuild: false },
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
