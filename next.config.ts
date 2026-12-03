import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Versión del despliegue: el cliente la compara con /api/version para avisar «Hay una versión nueva».
  env: { NEXT_PUBLIC_VERSION_APP: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_DEPLOYMENT_ID ?? "dev" },
};

export default nextConfig;
