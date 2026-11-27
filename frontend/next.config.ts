import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker image (see Dockerfile) ships .next/standalone with a server.js entry.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // Next rejects bare "*" / "**" patterns, so match any IPv4 host and any
  // two-label hostname (e.g. a `.local` name) instead of pinning this machine.
  allowedDevOrigins: ["*.*.*.*", "*.*"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    // Face model/runtime assets are version-pinned and immutable; caching them
    // keeps the one-time download from repeating on every dialog open.
    const immutable = [
      { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
    ];

    return [
      { source: "/models/:path*", headers: immutable },
      { source: "/ort/:path*", headers: immutable },
      { source: "/mediapipe/:path*", headers: immutable },
    ];
  },
};

export default nextConfig;
