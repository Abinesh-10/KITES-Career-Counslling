import type { NextConfig } from "next";

function hostnameOf(url: string | undefined) {
  try {
    return new URL(url ?? "").hostname;
  } catch {
    return null;
  }
}

const supabaseHost = hostnameOf(process.env.NEXT_PUBLIC_SUPABASE_URL);
const supabaseOrigin = supabaseHost ? `https://${supabaseHost}` : "";
const dev = process.env.NODE_ENV === "development";

/**
 * Which outside sites the browser may load from: Razorpay (checkout), Bunny
 * (player and uploads) and Supabase (files). Next.js needs inline scripts, and
 * the development server also needs eval and a websocket.
 */
const contentSecurityPolicy = Object.entries({
  "default-src": "'self'",
  "script-src": `'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://*.razorpay.com https://assets.mediadelivery.net`,
  "style-src": "'self' 'unsafe-inline'",
  "img-src": `'self' data: blob: ${supabaseOrigin} https://*.razorpay.com`,
  "font-src": "'self' data:",
  "connect-src": `'self' ${supabaseOrigin} https://video.bunnycdn.com https://*.razorpay.com${dev ? " ws: wss:" : ""}`,
  "frame-src": "https://player.mediadelivery.net https://iframe.mediadelivery.net https://*.razorpay.com",
  "frame-ancestors": "'none'",
  "object-src": "'none'",
  "base-uri": "'self'",
  "form-action": "'self'",
}).map(([name, value]) => `${name} ${value}`.trim()).join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
      : [],
  },
  experimental: {
    serverActions: { bodySizeLimit: "3mb" },
    // a page seen in the last 30 seconds reopens at once; saving clears this
    staleTimes: { dynamic: 30 },
  },
  async redirects() {
    return [
      { source: "/admissions", destination: "/counselling#admissions", permanent: true },
      // the About page is the home page
      { source: "/about", destination: "/", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          // browsers ignore this over plain http, so local development is unaffected
          ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
