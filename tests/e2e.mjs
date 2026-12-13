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

await check("the homepage is the agent page", async () => {
  const res = await get("/");
  ok(res.status === 200, `status ${res.status}`);
  const html = await res.text();
  ok(html.includes("<title>Your agent · Vendor Exit</title>"), "wrong title");
  ok(html.includes("Continue with GitHub"), "no GitHub button");
  ok(html.includes("Your own agent"), "no sign-in gate");
});

await check("/agent serves the same page", async () => {
  const res = await get("/agent");
  ok(res.status === 200, `status ${res.status}`);
  ok((await res.text()).includes("Your own agent"), "no gate");
});

await check("/agent/redirects to /agent", async () => {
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

await check("the sign-in redirect is correct", async () => {
  const res = await get("/auth/github?returnTo=/agent");
  ok(res.status === 303, `status ${res.status}`);
  const to = new URL(String(res.headers.get("location")));
  ok(to.origin === "https://github.com", `origin ${to.origin}`);
  ok(to.pathname === "/login/oauth/authorize", `path ${to.pathname}`);
  ok(Boolean(to.searchParams.get("client_id")), "no client_id");
  ok(to.searchParams.get("redirect_uri") === `${HOST}/auth/github/callback`, "wrong redirect_uri");
  ok(!to.searchParams.get("scope"), `scope must be empty, got ${to.searchParams.get("scope")}`);
  ok(Boolean(to.searchParams.get("state")), "no state");
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  ok(cookies.some((c) => c.startsWith("ve_state=")), "no state cookie");
  ok(cookies.some((c) => c.includes("HttpOnly")), "state cookie is not HttpOnly");
});

await check("the callback refuses a code it did not start", async () => {
  const res = await get("/auth/github/callback?code=abc&state=def");
  ok(res.status === 400, `status ${res.status} (503 means the client secret is missing)`);
});

await check("the assets are served with the right types", async () => {
  const css = await get("/agent/agent.css");
  ok(css.status === 200, `css ${css.status}`);
  ok(String(css.headers.get("content-type")).includes("text/css"), "css type");
  const js = await get("/agent/agent.js");
  ok(js.status === 200, `js ${js.status}`);
  ok(String(js.headers.get("content-type")).includes("javascript"), "js type");
});

await check("the vendor page the browser pays on is served at /hatchwork", async () => {
  const res = await get("/hatchwork/account/invoice");
  ok(res.status === 200, `status ${res.status}`);
  const html = await res.text();
  ok(html.includes("Pay invoice"), "no pay button");
  ok(html.includes("$4,800.00"), "no amount");
  ok(html.includes("acct 8821"), "no account on file");
});

await check("the vendor cancellation page is served", async () => {
  const res = await get("/hatchwork/account/retainer");
  ok(res.status === 200, `status ${res.status}`);
  ok((await res.text()).includes("Cancel retainer"), "no cancel button");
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

await check("sign-out is a POST", async () => {
  const res = await get("/auth/signout");
  ok([404, 405].includes(res.status), `status ${res.status}`);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
