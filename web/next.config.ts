import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Python server owns the API; proxy it so the browser sees one origin.
  async rewrites() {
    return [{ source: "/api/:path*", destination: "http://127.0.0.1:8000/api/:path*" }];
  },
  experimental: {
    // Agent calls (resume parsing, interviewer turns) can run past the 30 s default.
    // Keep this above the server's own agent timeout (TIMEOUT_S in agents.py).
    proxyTimeout: 240_000,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
