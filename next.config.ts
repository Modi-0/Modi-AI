import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

const securityHeaders = [
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'" + (isProduction ? "" : " 'unsafe-eval'"),
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://*.cloud.appwrite.io wss://*.cloud.appwrite.io https://generativelanguage.googleapis.com https://api.groq.com https://openrouter.ai https://*.upstash.io",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      ...(isProduction ? ["upgrade-insecure-requests"] : [])
    ].join("; ")
  },
  ...(isProduction
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : [])
];

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/chat": [
      "./knowledge/governance/modi-constitution.md",
      "./knowledge/governance/assessment-standard.md",
      "./knowledge/governance/diagram-capability-standard.md"
    ],
    "/api/assessments": [
      "./knowledge/governance/modi-constitution.md",
      "./knowledge/governance/assessment-standard.md",
      "./knowledge/governance/diagram-capability-standard.md"
    ],
  },
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  }
};

export default nextConfig;
