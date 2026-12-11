import { cpSync, existsSync, mkdirSync } from "node:fs";

const src = "node_modules/@spotify/basic-pitch/model";
const dst = "public/model";

if (!existsSync(src)) {
  console.warn("[copy-model] modello non trovato in", src);
} else {
  mkdirSync("public", { recursive: true });
  cpSync(src, dst, { recursive: true });
  console.log("[copy-model] modello copiato in", dst);
}
