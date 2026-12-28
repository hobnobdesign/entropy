// Bundles the game into ./docs (static site) for GitHub Pages / any static host.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "docs");

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "build"), { recursive: true });
fs.mkdirSync(path.join(OUT, "data"), { recursive: true });

for (const f of fs.readdirSync(path.join(ROOT, "src", "web"))) {
  fs.copyFileSync(path.join(ROOT, "src", "web", f), path.join(OUT, f));
}
const wasm = path.join(ROOT, "build", "game.wasm");
if (!fs.existsSync(wasm)) throw new Error("build/game.wasm missing - run `npm run build` first");
fs.copyFileSync(wasm, path.join(OUT, "build", "game.wasm"));
for (const f of fs.readdirSync(path.join(ROOT, "data"))) {
  if (f.endsWith(".json")) fs.copyFileSync(path.join(ROOT, "data", f), path.join(OUT, "data", f));
}
fs.writeFileSync(path.join(OUT, ".nojekyll"), "");
console.log("[dist] Static site written to docs/");
