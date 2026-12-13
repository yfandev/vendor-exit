import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("githubStart does not request read:user or full user OAuth scope", async () => {
  const src = await readFile(new URL("../worker/index.mjs", import.meta.url), "utf8");
  const match = src.match(/async function githubStart\([\s\S]*?\n\}/);
  assert.ok(match, "githubStart function not found in worker/index.mjs");
  const body = match[0];

  assert.doesNotMatch(
    body,
    /searchParams\.set\(\s*["']scope["']\s*,\s*["'][^"']*read:user[^"']*["']\s*\)/,
    "githubStart must not request read:user scope (triggers GitHub private-profile warning)",
  );
  assert.doesNotMatch(
    body,
    /searchParams\.set\(\s*["']scope["']\s*,\s*["']user["']\s*\)/,
    "githubStart must not request broad user scope",
  );
});
