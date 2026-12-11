import { defineConfig } from "vitest/config";

export default defineConfig({
  // Percorsi relativi: la build funziona sia in locale sia su GitHub Pages
  // sotto https://<org>.github.io/<repo>/
  base: "./",
  test: { environment: "node" },
});
