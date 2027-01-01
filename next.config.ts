import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Chromium and pdf.js stay as plain Node packages instead of being bundled.
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core", "pdfjs-dist"],
  // Files the PDF route reads at run time: the template font and the packed Chromium.
  outputFileTracingIncludes: Object.fromEntries(
    ["/api/cv/render", "/api/cvs/[id]/pdf", "/api/letters/[id]/pdf", "/api/mcp"].map((route) => [
      route,
      [
        "./node_modules/@fontsource/inter/*.css",
        "./node_modules/@fontsource/inter/files/inter-latin-*-normal.woff2",
        "./node_modules/@fontsource/inter/files/inter-latin-ext-*-normal.woff2",
        "./node_modules/@sparticuz/chromium/bin/**",
      ],
    ]),
  ),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
