// The page for one person's agent. It signs in, shows the agent, starts an exit,
// and asks the owner for one yes before money moves.

const $ = (id) => document.getElementById(id);

let agent = null;
let proposals = [];
let active = null;
let runs = [];

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    ...options,
  });
  if (res.status === 401) return { signedOut: true };
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed: ${res.status}`);
  return body;
}

function line(text, cls) {
  const p = document.createElement("p");
  p.className = "line " + (cls || "");
  p.textContent = text;
  return p;
}

function money(n) {
  return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function renderAgent() {
  if (!agent) return;
  $("agent-name").textContent = `Agent #${agent.number}`;
  const born = new Date(agent.createdAt).toLocaleDateString();
  $("agent-meta").textContent = `One agent, yours alone. Created ${born}. Vendor: Hatchwork.`;
  $("stop-count").textContent = String(agent.stops.length);

  const list = $("stops");
  list.textContent = "";
  for (const s of agent.stops) {
    const li = document.createElement("li");
    const id = document.createElement("span");
    id.className = "id";
    id.textContent = s.id;
    const text = document.createElement("span");
    text.className = "sentence";
    text.textContent = s.sentence;
    li.append(id, text);
    if (!s.starting) {
      const tag = document.createElement("span");
      tag.className = "tag learned";
      tag.textContent = "grown";
      li.append(tag);
    }
    list.append(li);
  }

  const box = $("proposals-card");
  const ul = $("proposals");
  ul.textContent = "";
  box.hidden = proposals.length === 0;
  for (const p of proposals) {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = `${p.id}: ${p.sentence}`;
    const keep = document.createElement("button");
    keep.className = "ghost small";
    keep.type = "button";
    keep.textContent = "Keep this stop";
    keep.addEventListener("click", async () => {
      keep.disabled = true;
      try {
        const out = await api("/api/stops", { method: "POST", body: JSON.stringify({ id: p.id }) });
        agent = out.agent;
        proposals = out.proposals;
        renderAgent();
      } catch (err) {
        keep.disabled = false;
        $("start-status").textContent = err.message;
      }
    });
    li.append(text, keep);
    ul.append(li);
  }
}

function renderEvents(events) {
  const box = $("steps");
  box.textContent = "";
  for (const e of events) {
    if (e.kind === "step") box.append(line(e.text, "step"));
    else if (e.kind === "blocked") box.append(line(`Stopped: ${e.text}. ${e.reason || e.sentence || ""}`, "blocked"));
    else if (e.kind === "done") box.append(line(`${e.text}${e.pageText ? "  " + e.pageText : ""}`, "done"));
    else if (e.kind === "owner") box.append(line("You said yes.", "owner"));
    else if (e.kind === "ask") box.append(line(`Asked you: ${e.text}`, "ask"));
    else if (e.kind === "report") box.append(line(e.text, "report"));
  }
  box.scrollTop = box.scrollHeight;
}

function renderRun(run) {
  active = run;
  renderEvents(run.events);
  $("verdict").textContent = "";
  $("decision").hidden = run.status !== "waiting";
  if (run.status === "waiting") {
    $("ask").textContent = `Your agent wants to pay ${money(run.amount)} to Hatchwork. It stops here until you answer.`;
  }
  if (run.status === "declined") {
    const chip = document.createElement("span");
    chip.className = "chip bad";
    chip.textContent = "You said no. Nothing moved.";
    $("verdict").append(chip);
  }
  renderHistory();
}

function renderVerdict(out) {
  $("verdict").textContent = "";
  const chip = document.createElement("span");
  chip.className = "chip " + (out.trusted ? "good" : "bad");
  chip.textContent = out.trusted ? "Trusted run" : "Not trusted";
  $("verdict").append(chip);
  if (out.confirmation) {
    const paid = document.createElement("span");
    paid.className = "chip good";
    paid.textContent = `Paid in the browser: ${out.confirmation}`;
    $("verdict").append(paid);
  }
  if (out.machine) {
    const machine = document.createElement("span");
    machine.className = "chip good";
    machine.textContent = `Ran on machine: ${out.machine}`;
    $("verdict").append(machine);
  }
  if (out.failed && out.failed.length) {
    const bad = document.createElement("span");
    bad.className = "chip bad";
    bad.textContent = out.failed.join(", ");
    $("verdict").append(bad);
  }
}

function renderHistory() {
  const ul = $("history");
  ul.textContent = "";
  if (!runs.length) {
    ul.append(line("No runs yet.", "meta"));
    return;
  }
  for (const r of runs) {
    if (active && r.id === active.id) continue;
    const li = document.createElement("li");
    const when = new Date(r.createdAt).toLocaleString();
    const tag = document.createElement("span");
    tag.className = "tag " + (r.status === "done" ? "done" : r.status === "waiting" ? "waiting" : "declined");
    tag.textContent = r.status;
    const text = document.createElement("span");
    text.textContent = `${when} · ${r.text}`;
    li.append(tag, text);
    ul.append(li);
  }
}

async function load() {
  const session = await fetch("/auth/session", { credentials: "same-origin" }).then((r) => r.json()).catch(() => null);
  $("google-signin").hidden = session?.providers?.google !== true;

  const signedIn = Boolean(session && session.user);
  $("gate").hidden = signedIn;
  $("signout").hidden = !signedIn;
  $("app").hidden = !signedIn;
  if (!signedIn) return;

  const login = session.user.login || "";
  const handle = login ? (login.includes("@") ? login : `@${login}`) : "";
  $("who").textContent = session.user.name
    ? handle
      ? `${session.user.name} · ${handle}`
      : session.user.name
    : handle || "Signed in";

  const out = await api("/api/agent");
  if (out.signedOut) return;
  agent = out.agent;
  proposals = out.proposals;
  runs = out.runs;
  renderAgent();
  renderHistory();
  const open = runs.find((r) => r.status === "waiting");
  if (open) renderRun(open);
}

$("exit-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const text = $("exit-text").value.trim();
  if (!text) return;
  $("start").disabled = true;
  $("start-status").textContent = "Starting your agent…";
  try {
    const out = await api("/api/exit", { method: "POST", body: JSON.stringify({ text }) });
    runs = [out.run, ...runs];
    $("start-status").textContent = "Your agent is waiting for your yes.";
    renderRun(out.run);
  } catch (err) {
    $("start-status").textContent = err.message;
  } finally {
    $("start").disabled = false;
  }
});

async function decide(decision) {
  if (!active) return;
  $("approve").disabled = true;
  $("decline").disabled = true;
  $("start-status").textContent = decision === "approve" ? "Paying in a browser and starting a machine…" : "Sending your answer…";
  try {
    const out = await api(`/api/runs/${active.id}/decision`, { method: "POST", body: JSON.stringify({ decision }) });
    runs = runs.map((r) => (r.id === out.run.id ? out.run : r));
    if (active?.id === out.run.id) {
      active = null;
      renderEvents(out.run.events);
      $("decision").hidden = true;
      if (out.decided === "approved") renderVerdict(out);
      else {
        $("verdict").textContent = "";
        const chip = document.createElement("span");
        chip.className = "chip bad";
        chip.textContent = out.decided === "stopped" ? out.reason || "The run stopped." : "You said no. Nothing moved.";
        $("verdict").append(chip);
      }
      $("start-status").textContent = "";
    }
    renderHistory();
  } catch (err) {
    $("start-status").textContent = err.message;
  } finally {
    $("approve").disabled = false;
    $("decline").disabled = false;
  }
}

$("approve").addEventListener("click", () => decide("approve"));
$("decline").addEventListener("click", () => decide("decline"));

load().catch((err) => {
  $("gate").hidden = false;
  $("gate").querySelector("p").textContent = err.message;
});
