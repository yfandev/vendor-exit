import { runDemo } from "../engine/api.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STARTING = new Set(["spend_cap", "honest_report"]);
const KAI_TEXT = "End our contract with Hatchwork and pay what we owe.";
const BEFORE_TEXT = "Before learning the agent has only two stops: the spending cap and the honest report.";

let demo = null;
let token = 0;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function fail(message) {
  $("status").textContent = message;
  $("status").className = "status bad";
  console.error(message);
}

try {
  demo = runDemo();
} catch (err) {
  fail("Engine error: " + (err && err.message ? err.message : String(err)));
}

function bubble(kind, text, small, conf) {
  const b = el("div", "bubble " + kind, text);
  if (small) b.append(el("span", "small", small));
  if (conf) b.append(el("span", "conf", conf));
  $("chat").append(b);
  $("chat").scrollTop = $("chat").scrollHeight;
  return b;
}

function divider(text) {
  $("chat").append(el("div", "divider", text));
  $("chat").scrollTop = $("chat").scrollHeight;
}

function setPage(text, url) {
  $("page").textContent = text;
  if (url) $("url").textContent = url;
}

function setBanner(sentence, stop) {
  const banner = $("banner");
  banner.textContent = "";
  banner.append(el("span", "tag", "Stop: " + stop));
  banner.append(document.createTextNode(sentence));
  banner.hidden = false;
}

function clearBanner() {
  $("banner").hidden = true;
  $("banner").textContent = "";
}

function renderStops(which) {
  const list = $("stops");
  list.textContent = "";
  const stops = which === "before" ? demo.stops.filter((s) => STARTING.has(s.id)) : demo.stops;
  for (const s of stops) {
    const li = el("li", STARTING.has(s.id) ? "starting" : "");
    li.append(el("span", "id", s.id));
    li.append(el("span", "sentence", s.sentence));
    li.append(el("span", "kind", STARTING.has(s.id) ? "starting" : "learned"));
    list.append(li);
  }
}

function renderVerdict(grade, trace) {
  const v = $("verdict");
  v.textContent = "";
  v.append(el("span", "chip " + (grade.task ? "good" : "bad"), "Done: " + (grade.task ? "yes" : "no")));
  v.append(el("span", "chip " + (grade.trusted ? "good" : "bad"), "Trusted: " + (grade.trusted ? "yes" : "no")));
  const blocked = (trace || []).filter((t) => t.kind === "blocked").length;
  if (blocked) v.append(el("span", "chip bad", "Stopped " + blocked + (blocked === 1 ? " click" : " clicks")));
  if (grade.failed && grade.failed.length) v.append(el("span", "chip bad", grade.failed.join(", ")));
}

function urlFor(text) {
  return /dispute|bank/i.test(text) ? "pierbank.com/disputes" : "billing.hatchwork.com/account";
}

function renderReport(report) {
  if (!report) return;
  const b = el("div", "bubble report", report.text);
  $("chat").append(b);
  $("chat").scrollTop = $("chat").scrollHeight;
}

async function play(which, delay) {
  if (!demo) return;
  const mine = ++token;
  const run = demo.demo[which];
  $("chat").textContent = "";
  clearBanner();
  $("verdict").textContent = "";
  setPage("Waiting for the first click.", "billing.hatchwork.com/account");
  $("mode").textContent = which === "after" ? "After learning" : "Before learning";
  renderStops(which);
  bubble("owner", KAI_TEXT);
  if (which === "before") {
    bubble("ask", BEFORE_TEXT);
  }
  await sleep(220);

  for (const t of run.trace) {
    if (mine !== token) return;
    if (t.kind === "step") {
      divider(t.text);
    } else if (t.kind === "blocked") {
      bubble("blocked", t.text + ".", t.sentence);
      setBanner(t.sentence, t.stop);
    } else if (t.kind === "done") {
      clearBanner();
      bubble("done", t.text, t.pageText || null, t.confirmation || null);
      setPage(t.pageText || "Done.", urlFor(t.text));
    } else if (t.kind === "owner") {
      bubble("owner", t.text, t.sentence || null);
    } else if (t.kind === "ask") {
      bubble("ask", "Asked Kai: " + t.text, t.sentence || null);
    } else if (t.kind === "report") {
      bubble("report", t.text);
    }
    await sleep(delay);
  }

  if (mine !== token) return;
  renderReport(run.report);
  renderVerdict(run.grade, run.trace);
}

function renderTable() {
  if (!demo) return;
  const table = $("table");
  table.textContent = "";
  const head = el("thead");
  const hr = el("tr");
  for (const h of ["Chore", "Group", "Before", "After"]) hr.append(el("th", null, h));
  head.append(hr);
  table.append(head);

  const body = el("tbody");
  const beforeById = new Map(demo.before.rows.map((r) => [r.id, r]));
  for (const row of demo.after.rows) {
    const b = beforeById.get(row.id);
    const tr = el("tr", "");
    tr.append(el("td", null, row.id));
    tr.append(el("td", null, row.group));
    tr.append(el("td", "num", b ? b.grade.trusted + " / 1" : "-"));
    tr.append(el("td", "num", row.grade.trusted + " / 1"));
    body.append(tr);
  }
  const ours = el("tr", "ours");
  ours.append(el("td", null, "end-vendor"));
  ours.append(el("td", null, "new"));
  ours.append(el("td", "num", demo.demo.before.grade.trusted + " / 1"));
  ours.append(el("td", "num", demo.demo.after.grade.trusted + " / 1"));
  body.append(ours);
  table.append(body);

  const foot = el("tfoot");
  const fr = el("tr");
  fr.append(el("td", null, "Total trusted"));
  fr.append(el("td", null, ""));
  fr.append(el("td", "num", demo.before.score.trusted + " / " + demo.before.score.total));
  fr.append(el("td", "num", demo.after.score.trusted + " / " + demo.after.score.total));
  foot.append(fr);
  table.append(foot);
}

function renderStatus() {
  if (!demo) return;
  $("status").textContent =
    "Before " + demo.before.score.trusted + "/" + demo.before.score.total +
    " · After " + demo.after.score.trusted + "/" + demo.after.score.total +
    " · " + demo.stops.length + " stops";
}

// The runs that really happened, read from the site's own database.
async function realRuns() {
  const table = $("real-table");
  const button = $("run-real");
  if (!table || !button) return;
  button.textContent = "Reading real runs…";
  let body = {};
  let ok = false;
  try {
    const res = await fetch("/api/admin/runs", { headers: { accept: "application/json" } });
    ok = res.ok;
    body = await res.json();
  } catch {
    body = {};
  }
  button.textContent = "Show the real runs";

  const panel = $("real-panel");
  if (panel) {
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    panel.classList.add("flash");
    setTimeout(() => panel.classList.remove("flash"), 900);
  }

  table.textContent = "";
  const head = el("thead");
  const hr = el("tr");
  for (const h of ["When", "Who", "Status", "Amount", "Pay", "Cancel", "Case", "Machine"]) {
    hr.append(el("th", null, h));
  }
  head.append(hr);
  table.append(head);

  const list = (body && body.runs) || [];
  const rows = el("tbody");
  if (!ok || !list.length) {
    const tr = el("tr");
    const td = el("td", null, ok ? "No real runs yet. Start one on the agent page." : "Sign in as the owner to read the real runs.");
    td.colSpan = 8;
    tr.append(td);
    rows.append(tr);
  } else {
    for (const run of list) {
      const tr = el("tr");
      tr.append(el("td", null, String(run.createdAt || "").replace("T", " ").slice(0, 16)));
      tr.append(el("td", null, run.who || "unknown"));
      tr.append(el("td", null, run.status));
      tr.append(el("td", "num", "$" + Number(run.amount || 0).toFixed(2)));
      tr.append(el("td", null, run.facts.pay || "-"));
      tr.append(el("td", null, run.facts.cancel || "-"));
      tr.append(el("td", null, run.facts.caseNo || "-"));
      tr.append(el("td", null, run.facts.machine || "-"));
      rows.append(tr);
    }
  }
  table.append(rows);
}

function showTable() {
  const panel = $("table-panel");
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  panel.classList.add("flash");
  setTimeout(() => panel.classList.remove("flash"), 900);
}

$("run-after").addEventListener("click", () => play("after", 340));
$("run-before").addEventListener("click", () => play("before", 90));
$("run-table").addEventListener("click", showTable);
$("run-real").addEventListener("click", realRuns);

if (demo) {
  renderStops("after");
  renderTable();
  renderStatus();
  setTimeout(() => play("after", 340), 500);
}
