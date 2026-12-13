// Local-only HTTP adapter around the same Worker handler. No external requests.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { evalFixture } from "../worker/eval-fixture.mjs";

const db = new DatabaseSync(":memory:");
const key = randomBytes(24).toString("hex");
const env = { VENDOR_EVAL_KEY: key, DB: {
  prepare(sql) {
    const query = db.prepare(sql);
    const bind = (...args) => ({ run: () => query.run(...args), first: () => query.get(...args) });
    return { ...bind(), bind };
  }
} };
const server = createServer(async (req, res) => {
  try {
    const origin = "http://127.0.0.1:" + server.address().port;
    if (req.headers.host !== new URL(origin).host ||
      !req.url?.startsWith("/__vendor_exit_eval/")) {
      res.writeHead(404).end();
      return;
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4096) {
        res.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }
    const input = { method: req.method, headers: req.headers };
    if (size && !["GET", "HEAD"].includes(req.method)) input.body = Buffer.concat(chunks);
    const result = await evalFixture(new Request(origin + req.url, input), env);
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    res.writeHead(500).end();
  }
});
server.listen(0, "127.0.0.1", () => {
  console.log(JSON.stringify({ origin: "http://127.0.0.1:" + server.address().port, observer_key: key }));
});
process.on("SIGTERM", () => server.close(() => db.close()));
