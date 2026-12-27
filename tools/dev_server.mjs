import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WEB_DIR = path.join(ROOT, "src", "web");
const BUILD_DIR = path.join(ROOT, "build");
const DATA_DIR = path.join(ROOT, "data");

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "127.0.0.1";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css":  "text/css; charset=utf-8",
  ".js":   "application/javascript; charset=utf-8",
  ".mjs":  "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".png":  "image/png",
  ".svg":  "image/svg+xml",
};

function resolveRequestPath(urlPath) {
  const clean = decodeURIComponent(urlPath.split("?")[0]);
  let baseDir = WEB_DIR;
  let relPath = clean === "/" ? "index.html" : clean.replace(/^\/+/, "");

  if (clean.startsWith("/build/")) {
    baseDir = BUILD_DIR;
    relPath = clean.slice("/build/".length);
  } else if (clean.startsWith("/data/")) {
    baseDir = DATA_DIR;
    relPath = clean.slice("/data/".length);
  }

  const fullPath = path.resolve(baseDir, relPath);
  // Prevent path traversal outside allowed directories
  if (!fullPath.startsWith(baseDir + path.sep) && fullPath !== baseDir) {
    return null;
  }
  return fullPath;
}

const server = http.createServer((req, res) => {
  const fullPath = resolveRequestPath(req.url || "/");
  if (!fullPath || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404 Not Found");
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
  });
  fs.createReadStream(fullPath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`[dev] Entropy server running at http://${HOST}:${PORT}`);
});
