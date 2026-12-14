import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5183,
    strictPort: false,
  },
  plugins: [{
    name: "docs-trailing-slash",
    // Production hosting redirects /docs to /docs/; do the same in dev.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== "/docs") return next();
        res.writeHead(307, { Location: "/docs/" }).end();
      });
    },
  }],
  build: {
    rollupOptions: { input: ["index.html", "classic.html", "docs/index.html"] },
    outDir: "dist",
    sourcemap: true,
  },
});
