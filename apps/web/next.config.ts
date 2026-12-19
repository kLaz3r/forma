import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

function collabConnectSources(): string {
  const url = process.env.NEXT_PUBLIC_COLLAB_URL;
  if (!url) return "";
  try {
    const parsed = new URL(url);
    return ` ${parsed.origin}`;
  } catch {
    return "";
  }
}

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js injects inline hydration scripts; the theme bootstrap is inline too.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ws: wss: https:${collabConnectSources()}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
  transpilePackages: [
    "@forma/canvas-core",
    "@forma/collaboration",
    "@forma/db",
    "@forma/shared",
  ],
  serverExternalPackages: ["pg", "konva", "sharp"],
};

export default nextConfig;
