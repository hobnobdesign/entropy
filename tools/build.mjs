import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SCHEMA, ARENAS } from "../schema/layout.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BUILD_DIR = path.join(ROOT, "build");
const WAT_DIR = path.join(ROOT, "src", "wat");
const WEB_DIR = path.join(ROOT, "src", "web");

// Ordered list of WAT source fragments (imports MUST come first in WebAssembly).
const WAT_IMPORTS = ["imports.wat"];
const WAT_BODY = [
  "math.wat",
  "world.wat",
  "ecs.wat",
  "skills.wat",
  "items.wat",
  "fov.wat",
  "astar.wat",
  "turn.wat",
  "render_pack.wat",
  "core.wat",
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function generateLayoutWat() {
  const lines = [
    ";; AUTO-GENERATED from schema/layout.mjs — DO NOT EDIT BY HAND",
  ];
  for (const [key, value] of Object.entries(SCHEMA)) {
    lines.push(`  (global $${key} i32 (i32.const ${value}))`);
  }
  return lines.join("\n") + "\n";
}

function generateLayoutJs() {
  const entries = Object.entries(SCHEMA)
    .map(([k, v]) => `  ${k}: ${v},`)
    .join("\n");
  const arenasJson = JSON.stringify(ARENAS, null, 2);

  return `// AUTO-GENERATED from schema/layout.mjs — DO NOT EDIT BY HAND
export const LAYOUT = Object.freeze({
${entries}
});

export const ARENAS = Object.freeze(${arenasJson});
`;
}

function readWatFragment(filename) {
  const fullPath = path.join(WAT_DIR, filename);
  const content = fs.readFileSync(fullPath, "utf8");
  return `  ;; =======================================================================\n  ;; ${filename}\n  ;; =======================================================================\n${content.trimEnd()}\n`;
}

function main() {
  const args = new Set(process.argv.slice(2));
  const noCompile = args.has("--no-compile");

  ensureDir(BUILD_DIR);
  ensureDir(WEB_DIR);

  // 1. Emit generated layout files
  const layoutWat = generateLayoutWat();
  const layoutJs = generateLayoutJs();

  const layoutWatPath = path.join(BUILD_DIR, "generated_layout.wat");
  const layoutJsPath = path.join(WEB_DIR, "generated_layout.js");
  fs.writeFileSync(layoutWatPath, layoutWat, "utf8");
  fs.writeFileSync(layoutJsPath, layoutJs, "utf8");

  // 2. Assemble single WAT module
  const importSections = WAT_IMPORTS.map(readWatFragment).join("\n");
  const bodySections = WAT_BODY.map(readWatFragment).join("\n");

  const combinedWat = [
    ";; AUTO-ASSEMBLED by tools/build.mjs — edit source fragments in src/wat/",
    "(module",
    importSections,
    `  (memory (export "memory") ${SCHEMA.INITIAL_PAGES} ${SCHEMA.MAX_PAGES})`,
    "",
    layoutWat,
    bodySections,
    ")",
    "",
  ].join("\n");

  const outWatPath = path.join(BUILD_DIR, "game.wat");
  const outWasmPath = path.join(BUILD_DIR, "game.wasm");
  fs.writeFileSync(outWatPath, combinedWat, "utf8");

  console.log(
    `[build] Assembled ${path.relative(ROOT, outWatPath)} (${SCHEMA.INITIAL_PAGES} pages = ${SCHEMA.TOTAL_BYTES / 1024} KiB)`
  );

  if (noCompile) {
    console.log("[build] Skipping wat2wasm (--no-compile)");
    return;
  }

  // 3. Compile via wat2wasm
  const result = spawnSync(
    "wat2wasm",
    [outWatPath, "-o", outWasmPath, "--debug-names"],
    { stdio: "inherit" }
  );

  if (result.error) {
    console.error(`[build] Failed to run wat2wasm: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  const stat = fs.statSync(outWasmPath);
  console.log(
    `[build] Compiled ${path.relative(ROOT, outWasmPath)} (${stat.size} bytes)`
  );
}

main();
