import { defineConfig } from "cf/config";

// Assets-only Worker: the Vite-built PWA in ./dist, deployed with `npm run deploy`.
export default defineConfig({
  worker: {
    name: "educate",
    compatibilityDate: "2026-12-01",
    domains: ["edu.davidp.dev"],
    assets: {
      notFoundHandling: "single-page-application",
    },
  },
});
