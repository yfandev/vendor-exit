import { createServer } from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = resolve(fileURLToPath(new URL("../public/", import.meta.url)));
const workerFile = resolve(publicDir, "worker.js");
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".md": "text/plain; charset=utf-8",
};

function respondText(res, status, message, method = "GET") {
  const buf = Buffer.from(message, "utf8");
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "content-length": String(buf.byteLength),
    "cache-control": "no-store",
  });
  res.end(method === "HEAD" ? undefined : buf);
}

createServer(async (req, res) => {
  const method = req.method || "GET";
  if (method !== "GET" && method !== "HEAD") {
    respondText(res, 405, "Method not allowed", method);
    return;
  }

  let decodedPath;
  try {
    const url = new URL(req.url || "/", "http://localhost");
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    respondText(res, 400, "Bad request", method);
    return;
  }

  if (decodedPath.includes("\0") || decodedPath.split("/").some((part) => part.startsWith("."))) {
    respondText(res, 404, "Not found", method);
    return;
  }

  let rel = decodedPath;
  if (rel === "/") rel = "/index.html";
  else if (rel === "/agent" || rel === "/agent/") rel = "/agent.html";
  else if (rel === "/live" || rel === "/live/") rel = "/live.html";
  else if (rel === "/app" || rel === "/app/") {
    res.writeHead(302, { location: "/" });
    res.end();
    return;
  }

  const file = resolve(publicDir, `.${rel}`);
  if (!file.startsWith(`${publicDir}${sep}`)) {
    respondText(res, 404, "Not found", method);
    return;
  }

  try {
    const asset = await realpath(file);
    if (!asset.startsWith(publicDir + sep) || asset === workerFile || file === workerFile) {
      respondText(res, 404, "Not found", method);
      return;
    }
    const info = await stat(asset);
    if (!info.isFile()) {
      respondText(res, 404, "Not found", method);
      return;
    }
    const body = await readFile(asset);
    const contentType = types[extname(file).toLowerCase()] || "application/octet-stream";
    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match || (!match[1] && !match[2])) {
        res.writeHead(416, { "content-range": `bytes */${body.byteLength}` });
        res.end();
        return;
      }
      let start = match[1] ? Number(match[1]) : Math.max(0, body.byteLength - Number(match[2]));
      let end = match[1] && match[2] ? Number(match[2]) : body.byteLength - 1;
      if (!match[1]) {
        start = Math.max(0, body.byteLength - Number(match[2]));
        end = body.byteLength - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= body.byteLength) {
        res.writeHead(416, { "content-range": `bytes */${body.byteLength}` });
        res.end();
        return;
      }
      end = Math.min(end, body.byteLength - 1);
      const chunk = body.subarray(start, end + 1);
      res.writeHead(206, {
        "content-type": contentType,
        "content-length": String(chunk.byteLength),
        "content-range": `bytes ${start}-${end}/${body.byteLength}`,
        "accept-ranges": "bytes",
        "x-content-type-options": "nosniff",
      });
      res.end(method === "HEAD" ? undefined : chunk);
      return;
    }
    res.writeHead(200, {
      "content-type": contentType,
      "content-length": String(body.byteLength),
      "accept-ranges": "bytes",
      "x-content-type-options": "nosniff",
    });
    res.end(method === "HEAD" ? undefined : body);
  } catch {
    if (rel === "/index.html") {
      respondText(res, 503, "Flagship build missing in public/. Run `npm run build` first.", method);
      return;
    }
    respondText(res, 404, "Not found", method);
  }
}).listen(port, host, () => {
  console.log("Vendor Exit serving public/ on http://" + host + ":" + port);
});
