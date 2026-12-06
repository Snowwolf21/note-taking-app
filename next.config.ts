import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { API_CONTENT_SECURITY_POLICY, STATIC_SECURITY_HEADERS } from "./src/lib/security-headers";

// Pages get their Content-Security-Policy, with a fresh nonce, from the middleware (src/middleware.ts).
const nextConfig: NextConfig = {
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  async headers() {
    return [
      { source: "/(.*)", headers: STATIC_SECURITY_HEADERS },
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: API_CONTENT_SECURITY_POLICY }] },
    ];
  },
};

// Source maps: with SENTRY_AUTH_TOKEN set (Vercel production and preview), the build uploads them to Sentry,
// so error reports show the original files and lines, then deletes the browser's copies, so the site never
// serves them. Without the token nothing is uploaded and the build carries on.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  silent: !process.env.CI,
  telemetry: false,
});
