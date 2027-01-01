import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Chromium and pdf.js stay as plain Node packages instead of being bundled.
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core", "pdfjs-dist"],
  // Files the PDF routes read at run time that tracing misses: the template font, the packed
  // Chromium, Playwright's browsers.json and pdf.js's worker (loaded on demand to read PDFs back).
  // The keys are globs, so "[id]" must be escaped or it is read as a character class.
  outputFileTracingIncludes: Object.fromEntries(
    [
      "/api/cv/render",
      "/api/cvs/\\[id\\]/pdf",
      "/api/letters/\\[id\\]/pdf",
      "/api/mcp",
      "/api/intake/jobs",
      "/api/intake/jobs/\\[fp\\]/cv",
      "/api/intake/jobs/\\[fp\\]/cover-letter",
    ].map((route) => [
      route,
      [
        "./node_modules/@fontsource/inter/*.css",
        "./node_modules/@fontsource/inter/files/inter-latin-*-normal.woff2",
        "./node_modules/@fontsource/inter/files/inter-latin-ext-*-normal.woff2",
        "./node_modules/@fontsource/alegreya/*.css",
        "./node_modules/@fontsource/alegreya/files/alegreya-latin-*.woff2",
        "./node_modules/@fontsource/alegreya/files/alegreya-latin-ext-*.woff2",
        "./node_modules/@sparticuz/chromium/bin/**",
        "./node_modules/playwright-core/browsers.json",
        "./node_modules/playwright-core/package.json",
        "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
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
