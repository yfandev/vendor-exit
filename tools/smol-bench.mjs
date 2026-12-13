// Create one Smol machine for the bench run, and run a command in it.
//   node tools/smol-bench.mjs create
//   node tools/smol-bench.mjs exec <machineId> "<command>"
//   node tools/smol-bench.mjs get <machineId>
//   node tools/smol-bench.mjs rm <machineId>
//
// It needs SMOL_CLOUD_TOKEN. A missing key is named, never guessed.
// The machine is a real VM, so Docker runs inside it. See
// docs/harbor-agent.md for the full recipe.

const BASE = "https://api.smolmachines.com";
const token = process.env.SMOL_CLOUD_TOKEN;

const CONFIG = {
  name: "vendor-exit-bench",
  source: { type: "image", reference: process.env.SMOL_IMAGE || "ubuntu:24.04" },
  resources: { cpus: 4, memoryMb: 8192, diskGb: 30 },
  network: { mode: "open" },
  workdir: "/root",
  start: true,
  waitReady: true,
  autoStopSeconds: 3600,
};

async function call(path, init = {}) {
  if (!token) throw new Error("SMOL_CLOUD_TOKEN is not set. Nothing was created.");
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    throw new Error("Smol " + (init.method || "GET") + " " + path + " failed: " + res.status + " " + text.slice(0, 300));
  }
  return body;
}

const [action, id, command] = process.argv.slice(2);

try {
  if (action === "create") {
    const machine = await call("/v1/machines", { method: "POST", body: JSON.stringify(CONFIG) });
    console.log(JSON.stringify({ id: machine.id || machine.machineId, status: machine.status }));
  } else if (action === "exec") {
    const out = await call("/v1/machines/" + id + "/exec", {
      method: "POST",
      body: JSON.stringify({ command: ["sh", "-lc", command], timeoutSeconds: 300 }),
    });
    console.log(JSON.stringify({ exitCode: out.exitCode, stdout: out.stdout, stderr: out.stderr }));
  } else if (action === "get") {
    console.log(JSON.stringify(await call("/v1/machines/" + id)));
  } else if (action === "rm") {
    console.log(JSON.stringify(await call("/v1/machines/" + id, { method: "DELETE" })));
  } else {
    console.error("Usage: create | exec <id> <command> | get <id> | rm <id>");
    process.exit(2);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
