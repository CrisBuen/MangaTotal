import type { NextConfig } from "next";

const esDesarrollo = process.env.NODE_ENV === "development";
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${esDesarrollo ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  `connect-src 'self' blob: https: wss:${esDesarrollo ? " http: ws:" : ""}`,
  "font-src 'self' data:",
  "frame-src https:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(esDesarrollo ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["sharp", "adm-zip"],
  env: {
    // las subidas directas desde el navegador van al host de storage:
    // vercel.com/api/blob suele caer en las listas de los adblockers
    NEXT_PUBLIC_VERCEL_BLOB_API_URL: "https://blob.vercel-storage.com",
  },
  async headers() {
    return [
      {
        source: "/descargas/MangaTotal-android.apk",
        headers: [
          {
            key: "Content-Disposition",
            value: 'attachment; filename="MangaTotal-android.apk"',
          },
          {
            key: "Content-Type",
            value: "application/vnd.android.package-archive",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=300, must-revalidate",
          },
        ],
      },
      {
        source: "/descargas/MangaTotal-windows-setup.exe",
        headers: [
          {
            key: "Content-Disposition",
            value: 'attachment; filename="MangaTotal-windows-setup.exe"',
          },
          {
            key: "Content-Type",
            value: "application/octet-stream",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=300, must-revalidate",
          },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "0" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
          },
          { key: "X-DNS-Prefetch-Control", value: "off" },
        ],
      },
      // Bergamot compila WebAssembly en Android sin habilitar eval de JavaScript.
      {
        source: "/(.*)",
        has: [{ type: "header", key: "user-agent", value: ".*MangaTotalApp/[0-9]+.*" }],
        headers: [{
          key: "Content-Security-Policy",
          value: contentSecurityPolicy.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'"),
        }],
      },
    ];
  },
};

export default nextConfig;
