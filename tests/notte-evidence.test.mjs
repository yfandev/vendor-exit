import assert from "node:assert/strict";
import { test } from "node:test";
import { notteFrame, notteReplay } from "../worker/notte-evidence.mjs";

const env = { NOTTE_API_KEY: "fixture" };
const origin = "https://ve.freebuff.site";

test("a live frame returns only JPEG bytes from the Hatchwork portal", async () => {
  const image = [0xff, 0xd8, 0xff, 0xd9];
  const raw = Buffer.from(image).toString("base64");
  const call = async (url, init) => {
    assert.equal(url, "https://api.notte.cc/sessions/session_1/page/observe?update_metadata=false");
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    return Response.json({
      screenshot: { raw, bboxes: [{ description: "private state" }] },
      metadata: { url: origin + "/hatchwork/account/invoice" },
      viewer_url: "https://notte.cc/private-control",
    });
  };
  assert.deepEqual(await notteFrame(env, origin, "session_1", call), Uint8Array.from(image));
  assert.equal(await notteFrame(env, origin, "../session_1", () => assert.fail("unexpected provider call")), null);
  const outside = () => Response.json({ screenshot: { raw }, metadata: { url: origin + "/admin" } });
  assert.equal(await notteFrame(env, origin, "session_1", outside), null);
});

test("recordings can be pending and only return an HTTPS MP4 URL", async () => {
  const result = await notteReplay(env, "session_1", async (url) => {
    assert.equal(url, "https://api.notte.cc/sessions/session_1/replay");
    return Response.json({ replay_status: "processing", retryable: true }, { status: 404 });
  });
  assert.deepEqual(result, { state: "processing" });
  const url = "https://video.fixture.test/hatchwork.mp4";
  assert.deepEqual(await notteReplay(env, "session_1", async () => Response.json({
    mp4_url: url, playlist_content: "not forwarded",
  })), { state: "ready", url });
  assert.deepEqual(await notteReplay(env, "session_1", async () => Response.json({
    mp4_url: "http://video.fixture.test/hatchwork.mp4",
  })), { state: "unavailable" });
});
