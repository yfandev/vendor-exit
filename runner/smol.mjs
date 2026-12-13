// Run the agent inside a Smol Machines cloud microVM.
// Docs: https://smolmachines.com/docs/cloud-api . Needs SMOL_CLOUD_TOKEN.

const BASE = process.env.SMOL_CLOUD_URL || "https://api.smolmachines.com";

function token() {
  const t = process.env.SMOL_CLOUD_TOKEN;
  if (!t) throw new Error("SMOL_CLOUD_TOKEN is not set. Create a key at https://smolmachines.com/console/keys.");
  return t;
}

async function call(path, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token()}`, "content-type": "application/json", ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Smol Machines ${init.method || "GET"} ${path} failed: ${res.status} ${JSON.stringify(body)}`);
  return body;
}

export async function createMachine(name = "vendor-exit") {
  return call("/v1/machines", {
    method: "POST",
    body: JSON.stringify({
      name,
      source: { type: "image", reference: "node:22-alpine" },
      resources: { cpus: 2, memoryMb: 1024, diskGb: 10 },
      network: { mode: "open" },
      workdir: "/workspace",
      start: true,
      waitReady: true,
      autoStopSeconds: 600,
    }),
  });
}

export async function exec(machineId, command, timeoutSeconds = 300, env) {
  return call(`/v1/machines/${machineId}/exec`, {
    method: "POST",
    body: JSON.stringify({ command, timeoutSeconds, ...(env ? { env } : {}) }),
  });
}

export async function destroyMachine(machineId) {
  return call(`/v1/machines/${machineId}`, { method: "DELETE" });
}

export function hasSmol() {
  return Boolean(process.env.SMOL_CLOUD_TOKEN);
}
