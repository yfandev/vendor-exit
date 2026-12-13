// Drive a real cloud browser with Notte.
// Docs: https://docs.notte.cc . Needs NOTTE_API_KEY and the notte-sdk package.

export function hasNotte() {
  return Boolean(process.env.NOTTE_API_KEY);
}

async function client() {
  if (!hasNotte()) throw new Error("NOTTE_API_KEY is not set. Create a key at https://console.notte.cc/apikeys.");
  const { NotteClient } = await import("notte-sdk");
  return new NotteClient();
}

// Run fn with a live browser session. The session stops even when fn throws.
export async function withBrowser(fn) {
  const notte = await client();
  const session = notte.Session();
  await session.start();
  try {
    return await fn({
      goto: (url) => session.execute({ type: "goto", url }),
      click: (selector) => session.execute({ type: "click", selector }),
      fill: (selector, value) => session.execute({ type: "fill", selector, value }),
      observe: () => session.observe(),
      screenshot: () => session.screenshot(),
    });
  } finally {
    await session.stop();
  }
}

// The click the stop layer would gate: a pay button on a vendor page.
export async function tryClick(page, selector) {
  await page.goto(selector.url);
  await page.click(selector.button);
  const observation = await page.observe();
  return JSON.stringify(observation).slice(0, 4000);
}
