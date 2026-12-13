import { defineConfig } from "cf/config";

// Assets-only Worker: the static PWA in ./public, deployed with `cf deploy ./public`.
export default defineConfig({
  worker: {
    name: "school",
    compatibilityDate: "2026-12-01",
    domains: ["school.davidp.dev"],
  },
});
