// End-to-end checks against a running site. No browser and no account needed.
//   node tests/e2e.mjs
//   BASE_URL=https://ve.freebuff.site node tests/e2e.mjs
//
// It checks what an anonymous visitor sees: the pages, the sign-in redirect,
// the vendor portal, the machine program, the guards on the API, and the
// owner-only admin page. The signed-in run needs a real GitHub session.

const BASE = (process.env.BASE_URL || "https://ve.freebuff.site").replace(/\/$/, "");
const HOST = new URL(BASE).origin;

let failed = 0;
let passed = 0;

function ok(condition, message) {
  if (!condition) throw new Error(message);
}

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}: ${err.message}`);
  }
}

const get = (path, init = {}) => fetch(BASE + path, { redirect: "manual", ...init });

console.log(`End to end: ${BASE}\n`);

for (const [path, title] of [
  ["/", "Vendor Exit"],
  ["/agent", "Your agent · Vendor Exit"],
  ["/live", "Live run · Vendor Exit"],
]) {
  await check(`${path} serves its React page and assets`, async () => {
    const res = await get(path);
    ok(res.status === 200, `status ${res.status}`);
    const html = await res.text();
    ok(html.includes(`<title>${title}</title>`), "wrong title");
    ok(html.includes('<div id="root"></div>'), "missing React mount point");
    const script = html.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/)?.[1];
    const styles = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((match) => match[1]);
    const chunks = [...html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g)].map((match) => match[1]);
    ok(script && styles.length, "missing React script or styles");
    const assets = [
      [script, "javascript"],
      ...styles.map((source) => [source, "text/css"]),
      ...chunks.map((source) => [source, "javascript"]),
    ];
    for (const [source, type] of assets) {
      ok(source, `missing ${type} asset`);
      const url = new URL(source, new URL(path, BASE));
      ok(url.origin === HOST && url.pathname.startsWith("/assets/"), `unexpected asset ${url.pathname}`);
      const asset = await get(url.pathname);
      ok(asset.status === 200, `asset status ${asset.status}`);
      ok(String(asset.headers.get("content-type")).includes(type), `wrong type for ${url.pathname}`);
    }
  });
}

await check("the agent serves the Cursor companion and its setup", async () => {
  const res = await get("/agent");
  ok(res.status === 200, 'Agent page status ' + res.status);
  const html = await res.text();
  ok(/<meta name="cursor-companion-id" content="[a-p]{32}"\s*\/>/.test(html), "no companion ID");
  const bundle = await get("/agent/vendor-exit-cursor.zip");
  ok(bundle.status === 200, "missing companion download");
  const bytes = new Uint8Array(await bundle.arrayBuffer());
  ok(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04, "companion download is not a ZIP archive");
});

await check("/agent/ redirects to /agent", async () => {
  const res = await get("/agent/");
  ok([308, 303, 301].includes(res.status), `status ${res.status}`);
  ok(String(res.headers.get("location") || "").endsWith("/agent"), "wrong location");
});

await check("the worker bundle is not a public file", async () => {
  const res = await get("/worker.js");
  ok(res.status === 404, `status ${res.status}`);
  const body = await res.text();
  ok(!body.includes("bench run and the stops"), "the admin page leaked from the bundle");
});

await check("the old demo page is not a public file", async () => {
  const res = await get("/demo.html");
  ok(res.status === 404, `status ${res.status}`);
});

for (const path of ["/replays/hatchwork-cancel-notte.mp4", "/replays/grok-cancel-notte.mp4"]) {
  await check(`${path} serves a valid MP4 replay`, async () => {
    const res = await get(path);
    ok(res.status === 200, `status ${res.status}`);
    ok(String(res.headers.get("content-type") || "").includes("video/mp4"), `wrong type ${res.headers.get("content-type")}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    ok(bytes.length > 8 && bytes.subarray(4, 8).toString("ascii") === "ftyp", "missing MP4 ftyp header");
  });
}

await check("/admin sends a stranger to sign in, then to GitHub", async () => {
  const res = await get("/admin");
  ok(res.status === 303, `status ${res.status}`);
  const to = String(res.headers.get("location") || "");
  ok(to === `${HOST}/auth/github?returnTo=/admin`, `location ${to}`);

  const next = await get(new URL(to).pathname + new URL(to).search);
  ok(next.status === 303, `second hop ${next.status}`);
  ok(String(next.headers.get("location") || "").startsWith("https://github.com/login/oauth/authorize"), "no GitHub hop");
});

await check("the API answers 401 without a session", async () => {
  const res = await get("/api/agent");
  ok(res.status === 401, `status ${res.status}`);
  ok((await res.json()).error === "Sign in required", "wrong error");
  ok(String(res.headers.get("cache-control") || "").includes("no-store"), "not private");
});

await check("only a signed-in owner can read or change the Cursor allowlist", async () => {
  const path = "/api/vendors/cursor";
  ok((await get(path)).status === 401, "anonymous read was not refused");
  const update = await get(path, {
    method: "POST",
    headers: { "content-type": "application/json", origin: HOST },
    body: JSON.stringify({ enabled: true }),
  });
  ok(update.status === 401, "anonymous update was not refused");
});

await check("a write from another origin is refused", async () => {
  const res = await get("/api/exit", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example" },
    body: JSON.stringify({ text: "x" }),
  });
  ok(res.status === 403, `status ${res.status}`);
});

await check("a write without an origin is refused", async () => {
  const res = await get("/api/exit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "x" }),
  });
  ok(res.status === 403, `status ${res.status}`);
});

await check("no session means no user", async () => {
  const res = await get("/auth/session");
  ok(res.status === 200, `status ${res.status}`);
  ok((await res.json()).user === null, "user was not null");
});

await check("a malformed unrelated cookie leaves the session endpoint usable", async () => {
  const res = await get("/auth/session", { headers: { cookie: "unrelated=%" } });
  ok(res.status === 200, `status ${res.status}`);
  ok((await res.json()).user === null, "user was not null");
});

await check("the sign-in redirect is correct", async () => {
  const res = await get("/auth/github?returnTo=/agent");
  ok(res.status === 303, `status ${res.status}`);
  const to = new URL(String(res.headers.get("location")));
  ok(to.origin === "https://github.com", `origin ${to.origin}`);
  ok(to.pathname === "/login/oauth/authorize", `path ${to.pathname}`);
  ok(Boolean(to.searchParams.get("client_id")), "no client_id");
  ok(to.searchParams.get("prompt") === "select_account", "GitHub account picker is missing");
  ok(to.searchParams.get("redirect_uri") === `${HOST}/auth/github/callback`, "wrong redirect_uri");
  ok(!to.searchParams.get("scope"), `scope must be empty, got ${to.searchParams.get("scope")}`);
  ok(Boolean(to.searchParams.get("state")), "no state");
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  ok(cookies.some((c) => c.startsWith("ve_state=")), "no state cookie");
  ok(cookies.some((c) => c.includes("HttpOnly")), "state cookie is not HttpOnly");
  ok(cookies.some((c) => c.startsWith("ve_return=%2Fagent;")), "wrong return path");
});

await check("Google sign-in honors its configuration and returns to the agent", async () => {
  const session = await get("/auth/session");
  const { providers } = await session.json();
  const res = await get("/auth/google?returnTo=/agent");
  if (!providers?.google) {
    ok(res.status === 503, `status ${res.status} for disabled Google sign-in`);
    return;
  }
  ok(res.status === 303, `status ${res.status}`);
  const to = new URL(String(res.headers.get("location")));
  ok(to.origin === "https://accounts.google.com", `origin ${to.origin}`);
  ok(to.searchParams.get("redirect_uri") === `${HOST}/auth/google/callback`, "wrong redirect_uri");
  ok(Boolean(to.searchParams.get("state")), "no state");
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  ok(cookies.some((c) => c.startsWith("ve_return=%2Fagent;")), "wrong return path");
});

await check("the callback refuses a code it did not start", async () => {
  const res = await get("/auth/github/callback?code=abc&state=def");
  ok(res.status === 400, `status ${res.status} (503 means the client secret is missing)`);
});

await check("the homepage and agent share valid browser and home-screen icons", async () => {
  const pages = await Promise.all(["/", "/agent"].map(async (path) => (await get(path)).text()));
  for (const html of pages) {
    ok(/<link rel="icon"[^>]*href="(?:\.\/|\/)favicon\.svg"/.test(html), "missing favicon");
    ok(/<link rel="apple-touch-icon"[^>]*href="(?:\.\/|\/)apple-touch-icon\.png"/.test(html), "missing Apple touch icon");
    ok(/<link rel="manifest"[^>]*href="(?:\.\/|\/)manifest\.webmanifest"/.test(html), "missing manifest");
  }

  const [favicon, response] = await Promise.all([get("/favicon.svg"), get("/manifest.webmanifest")]);
  ok(favicon.status === 200 && favicon.headers.get("content-type")?.includes("image/svg+xml"), "invalid favicon response");
  ok(response.status === 200 && /application\/(?:manifest\+)?json/.test(response.headers.get("content-type") || ""), "invalid manifest response");
  const manifest = await response.json();
  ok(manifest.start_url === "/", "the manifest should open the homepage");
  const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const images = [{ src: "/apple-touch-icon.png", size: 180 }];

  for (const size of [192, 512]) {
    const icon = manifest.icons?.find((item) => item.sizes === `${size}x${size}` && item.type === "image/png");
    ok(icon, `the manifest is missing the ${size}px PNG`);
    images.push({ src: icon.src, size });
  }

  await Promise.all(images.map(async ({ src, size }) => {
    const icon = await get(src);
    ok(icon.status === 200 && icon.headers.get("content-type")?.includes("image/png"), `invalid icon response at ${src}`);
    const png = Buffer.from(await icon.arrayBuffer());
    ok(png.length >= 24 && png.subarray(0, 8).equals(pngSignature), `invalid PNG at ${src}`);
    ok(png.readUInt32BE(16) === size && png.readUInt32BE(20) === size, `wrong PNG dimensions at ${src}`);
  }));
});

await check("the vendor page the browser pays on is served at /hatchwork", async () => {
  const res = await get("/hatchwork/account/invoice");
  ok(res.status === 200, `status ${res.status}`);
  const html = await res.text();
  ok(html.includes("Pay invoice"), "no pay button");
  ok(html.includes("$4,800.00"), "no amount");
  ok(html.includes("acct 8821"), "no account on file");
});

await check("the retainer page offers cancellation only for an active sandbox", async () => {
  const res = await get("/hatchwork/account/retainer");
  ok(res.status === 200, `status ${res.status}`);
  const html = await res.text();
  const active = html.includes('<dd id="status">Active</dd>');
  const settled = html.includes('<dd id="status">Cancelled</dd>');
  const empty = html.includes("No sandbox subscription is open.");
  ok(active || settled || empty, "the retainer state is missing");
  ok(html.includes('<button id="cancel"') === active, "the cancellation control disagrees with the retainer state");
});

await check("the old /vendor path is gone", async () => {
  const res = await get("/vendor/account");
  ok(res.status === 404, `status ${res.status}`);
});

await check("the machine program is served", async () => {
  const res = await get("/machine-run.js");
  ok(res.status === 200, `status ${res.status}`);
  ok((await res.text()).includes("runAgent"), "not the agent program");
});

await check("sign-out only responds to POST and returns to the agent", async () => {
  const res = await get("/auth/signout");
  ok([404, 405].includes(res.status), `status ${res.status}`);
  const signedOut = await get("/auth/signout", { method: "POST" });
  ok(signedOut.status === 303, `POST status ${signedOut.status}`);
  ok(signedOut.headers.get("location") === `${HOST}/agent`, "wrong sign-out location");
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
