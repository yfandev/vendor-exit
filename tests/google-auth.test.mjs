import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  buildGoogleAuthUrl,
  exchangeGoogleCode,
  fetchGoogleUser,
} from "../worker/google-auth.mjs";

test("buildGoogleAuthUrl creates standard Google OAuth URL with state and redirect_uri", () => {
  const href = buildGoogleAuthUrl({
    clientId: "123456.apps.googleusercontent.com",
    origin: "https://ve.freebuff.site/",
    state: "state-abc",
  });
  const url = new URL(href);
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.pathname, "/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("client_id"), "123456.apps.googleusercontent.com");
  assert.equal(url.searchParams.get("redirect_uri"), "https://ve.freebuff.site/auth/google/callback");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("scope"), "openid email profile");
  assert.equal(url.searchParams.get("state"), "state-abc");
  assert.equal(url.searchParams.get("prompt"), "select_account");
});

test("exchangeGoogleCode posts form-encoded payload and handles errors", async () => {
  let captured;
  const okRes = await exchangeGoogleCode({
    code: "auth-code",
    clientId: "cid",
    clientSecret: "csec",
    origin: "https://ve.freebuff.site",
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return new Response(JSON.stringify({ access_token: "ya29.token" }), { status: 200 });
    },
  });
  assert.equal(captured.url, "https://oauth2.googleapis.com/token");
  assert.equal(captured.init.method, "POST");
  assert.equal(captured.init.headers["content-type"], "application/x-www-form-urlencoded");
  assert.match(captured.init.body, /grant_type=authorization_code/);
  assert.match(captured.init.body, /redirect_uri=https%3A%2F%2Fve\.freebuff\.site%2Fauth%2Fgoogle%2Fcallback/);
  assert.deepEqual(okRes, { ok: true, accessToken: "ya29.token" });

  const badRes = await exchangeGoogleCode({
    code: "bad",
    clientId: "cid",
    clientSecret: "csec",
    origin: "https://ve.freebuff.site",
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: "invalid_grant", error_description: "Code expired" }), {
        status: 400,
      }),
  });
  assert.deepEqual(badRes, { ok: false, error: "Code expired" });
});

test("fetchGoogleUser scopes sub to google:, verifies email, and fails closed", async () => {
  const verified = await fetchGoogleUser({
    accessToken: "tok",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          sub: "10987654321",
          email: "ada@example.com",
          email_verified: true,
          name: "Ada Lovelace",
        }),
        { status: 200 },
      ),
  });
  assert.deepEqual(verified, {
    ok: true,
    user: { sub: "google:10987654321", login: "ada@example.com", name: "Ada Lovelace" },
  });

  const unverified = await fetchGoogleUser({
    accessToken: "tok",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          sub: "10987654321",
          email: "unverified@example.com",
          email_verified: false,
          name: "Unverified User",
        }),
        { status: 200 },
      ),
  });
  assert.deepEqual(unverified, {
    ok: true,
    user: { sub: "google:10987654321", login: "", name: "Unverified User" },
  });

  const missingSub = await fetchGoogleUser({
    accessToken: "tok",
    fetchImpl: async () => new Response(JSON.stringify({ email: "x@y.com" }), { status: 200 }),
  });
  assert.equal(missingSub.ok, false);
});

test("worker/index.mjs wires Google routes with CSRF state, session providers, and admin guard", async () => {
  const src = await readFile(new URL("../worker/index.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(p === "\/auth\/google"\) return googleStart\(request, env\);/);
  assert.match(src, /if \(p === "\/auth\/google\/callback"\) return googleCallback\(request, env\);/);
  assert.match(src, /GOOGLE_STATE_COOKIE/);
  assert.match(src, /providers:\s*\{[\s\S]*google:\s*googleEnabled\(env\)/);
  assert.match(src, /startsWith\("github:"\)/);
});
