import type { NextConfig } from "next";

// Security headers sent with every response.
//
// The content security policy limits what a page may load and talk to: scripts and
// styles from this site only, images from anywhere over https (flyers come from many
// hosts), and network requests only to this site and its Supabase project. Inline
// scripts stay allowed because Next.js needs them to start the page, so this is a
// containment layer, not a complete XSS defence.
//
// Framing is deliberately NOT restricted: the calendar is meant to be embeddable.
const isDev = process.env.NODE_ENV !== "production";

const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host;
  } catch {
    return "";
  }
})();
const supabaseSources = supabaseHost ? ` https://${supabaseHost} wss://${supabaseHost}` : "";

const contentSecurityPolicy = [
  "default-src 'self'",
  // 'unsafe-eval' and websockets are only for the dev server's hot reload.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${supabaseSources}${isDev ? " ws: http://localhost:*" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
