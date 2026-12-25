import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // npm run pack builds a copy that runs without the project folder.
  ...(process.env.JOTWHEN_PACK ? { output: "standalone" as const, distDir: ".next-pack" } : {}),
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
