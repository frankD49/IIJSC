import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next dev` and `next build` share .next by default — a build while the dev
  // server runs wipes the dev manifest mid-write and kills the server. Point
  // dev output at its own directory so the two never collide.
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
};

export default nextConfig;
