import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// 画像は Cloudflare R2（Worker）から配信する。Vercel には optimized/ が
// 存在しないため、配信先が未設定のままデプロイすると全画像が 404 になる。
// 気付けるよう本番ビルドだけ早期に失敗させる。
if (process.env.VERCEL && !process.env.NEXT_PUBLIC_IMAGE_BASE_URL) {
  throw new Error(
    "NEXT_PUBLIC_IMAGE_BASE_URL is not set. Set the Cloudflare Worker URL in the Vercel project settings.",
  );
}

/**
 * CSP。Next.js のインライン script / style と Vercel Analytics を許可しつつ、
 * 外部オリジンは画像（Cloudflare R2 / Worker など）に限定する。
 * dev では HMR 用に eval / WebSocket を追加する。
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' https:${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' https:",
  // Spotify の埋め込みプレイヤーを許可（未指定だと default-src 'self' でブロックされる）
  "frame-src 'self' https://open.spotify.com https://embed.spotify.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  isDev ? "" : "upgrade-insecure-requests",
]
  .filter(Boolean)
  .join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  devIndicators: false, // オブジェクトではなく、直接 false を指定します
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    // content/blog は fs で動的に読むため、動的 Route Handler には
    // 明示的に同梱しないと Vercel の関数から見えない。
    "/api/markdown": ["./content/blog/**/*"],
    "/api/mcp": ["./content/blog/**/*"],
    "/api/a2a": ["./content/blog/**/*"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
