import { startScene } from "/scene.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ---------------- 3D hero ---------------- */
const PHASES = {
  armed: "A quantum adversary arrives…",
  pulse: "Shor's algorithm runs against the curve.",
  shatter: "The secp256k1 key breaks. The lattice holds.",
  held: "ML-DSA-87 still stands. That's the key QoreGap signs with.",
};
try {
  const scene = startScene($("scene"));
  scene.onPhase((p) => { $("phase").textContent = PHASES[p]; $("phase").classList.toggle("held", p === "held"); });
  $("replay").onclick = () => { scrollTo({ top: 0 }); scene.replay(); };
} catch (e) {
  console.error(e);
  $("phase").textContent = "3D view unavailable in this browser (WebGL is off).";
}

/* ---------------- deck ---------------- */
const slides = [...document.querySelectorAll(".slide")];
let cur = 0;
function go(n) {
  const next = Math.max(0, Math.min(slides.length - 1, n));
  slides.forEach((s, i) => { s.classList.toggle("on", i === next); s.classList.toggle("back", i < next); });
  cur = next;
  $("count").textContent = `${cur + 1} / ${slides.length}`;
  $("slideName").textContent = slides[cur].dataset.title;
  $("prev").disabled = cur === 0; $("next").disabled = cur === slides.length - 1;
}
$("prev").onclick = () => go(cur - 1);
$("next").onclick = () => go(cur + 1);
$("present").onclick = () => {
  const d = $("deckEl");
  if (document.fullscreenElement) document.exitFullscreen(); else d.requestFullscreen?.().then(() => d.focus());
};
document.addEventListener("fullscreenchange", () => { $("present").textContent = document.fullscreenElement ? "Exit" : "Present"; });
const deckInView = () => { const r = $("deckEl").getBoundingClientRect(); return r.top < innerHeight * 0.6 && r.bottom > innerHeight * 0.4; };
addEventListener("keydown", (e) => {
  if (e.target.matches("input, textarea")) return;
  if (!document.fullscreenElement && !deckInView()) return;
  if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); go(cur + 1); }
  if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); go(cur - 1); }
  if (e.key === "Home") go(0);
  if (e.key === "End") go(slides.length - 1);
});
// swipe on touch
let sx = null;
$("slides").addEventListener("touchstart", (e) => (sx = e.touches[0].clientX), { passive: true });
$("slides").addEventListener("touchend", (e) => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1)); sx = null; });
go(0);

/* ---------------- live demo ---------------- */
let EXP = "https://explore.qore.network/tx/", HAS_KEYS = false;
const tok = (x) => (Number(BigInt(x)) / 1e18).toLocaleString();
const link = (h) => (h.startsWith("0x") ? `<a href="${EXP}${h}" target="_blank" rel="noopener">${h}</a>` : esc(h));
const keyLine = (k) => (k.registered
  ? `<span class="ok">ML-DSA-87 registered</span>, ${k.pubkeyBytes} bytes, possession ${k.possessionProven ? "proven" : "not proven"}`
  : '<span class="no">no PQ key</span>');
function winLine(w) {
  if (!w) return '<span class="muted">needs .env to read</span>';
  if (!w.found) return '<span class="ok">none open</span>';
  const t = (w.allowedTargets || []).length;
  return w.live ? `<span class="ok">open</span>, ${w.remainingTxs} txs left, ${t ? `scoped to ${t} contracts` : "unscoped"}` : '<span class="muted">closed or expired</span>';
}
const LABELS = {
  registerPqcKeyVictim: "Owner registers ML-DSA-87 key", registerPqcKeyAttacker: "Relayer registers ML-DSA-87 key",
  pqPermit: "Gasless PQ permit (permitPQ)", attackVulnerableWindowClosed: "Classical permit drain, window closed: blocked",
  attackGatedRevert: "Classical permit on PQ-protected token: NoPQConsent", windowRaceGatedTokenRevert: "Live window, gated token: NoPQConsent",
  exhaust_victimTx: "Owner's single tx (exhausts the window)", registerConsent: "Consent registered (fallback flow)", legitPermit: "Consented classical permit",
  openWindowAttackerScoped: "Relayer window opened, scoped", openWindowVictimScoped: "Owner window opened, scoped", closeWindowVictimScoped: "Owner window closed",
};
async function load() {
  let s;
  try { s = await (await fetch("/api/state")).json(); } catch { s = { error: "server not reachable" }; }
  if (s.error) { $("owner").innerHTML = `<dt>status</dt><dd class="no">${esc(s.error)}</dd>`; return; }
  EXP = s.explorer; HAS_KEYS = s.hasKeys;
  $("owner").innerHTML = `<dt>address</dt><dd>${s.V}</dd><dt>PQ key, via 0x…0a02</dt><dd>${keyLine(s.vKey)}</dd><dt>EVM window</dt><dd>${winLine(s.vWin)}</dd><dt>PQP balance</dt><dd>${tok(s.vBal)}</dd>`;
  $("relayer").innerHTML = `<dt>address</dt><dd>${s.R}</dd><dt>PQ key, via 0x…0a02</dt><dd>${keyLine(s.rKey)}</dd><dt>EVM window</dt><dd>${winLine(s.rWin)}</dd><dt>token</dt><dd>${s.contracts.PQPermitToken}</dd>`;
  $("allow").textContent = tok(s.allowance);
  $("nonce").textContent = `owner's permit nonce: ${s.nonce}`;
  $("go").disabled = !HAS_KEYS;
  if (!HAS_KEYS) $("pqlog").textContent = "Read-only: this server has no test keys in .env.";
  const contracts = Object.entries(s.contracts).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("");
  const txs = Object.entries(s.txs).map(([k, v]) => `<tr><td>${esc(LABELS[k] ?? k)}</td><td>${link(v)}</td></tr>`).join("");
  $("ev").innerHTML = `<tr class="group"><td colspan="2">Contracts</td></tr>${contracts}<tr class="group"><td colspan="2">Transactions</td></tr>${txs}`;
}
async function post(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
  return r.json();
}
$("go").onclick = async () => {
  const b = $("go"); b.disabled = true; b.textContent = "Signing and relaying…";
  $("pqlog").textContent = "Signing with ML-DSA-87, then waiting for the block…";
  try {
    const r = await post("/api/pq-permit", { value: $("val").value });
    $("pqlog").innerHTML = (r.steps || []).map(esc).join("\n") + "\n" +
      (r.ok ? `<span class="ok">Approved. The owner sent nothing.</span>\n${link(r.hash)}` : `<span class="no">Not approved: ${esc(r.reason || r.error || "see the step above")}</span>`);
  } catch (e) { $("pqlog").innerHTML = `<span class="no">Request failed: ${esc(e.message)}</span>`; }
  b.textContent = "Sign and relay"; b.disabled = !HAS_KEYS; load();
};
document.querySelectorAll("button[data-a]").forEach((b) => (b.onclick = async () => {
  b.disabled = true; $("atklog").textContent = `${b.textContent}: simulating against testnet…`;
  try {
    const r = b.dataset.a === "forged" ? await post("/api/forged") : await post("/api/classical", { token: b.dataset.t });
    $("atklog").innerHTML = `${esc(b.textContent)}\n` + (r.steps || []).map(esc).join("\n") + "\n" +
      (r.blocked ? `<span class="ok">Blocked: ${esc(r.reason)}</span>` : `<span class="no">${esc(r.reason || r.error)}</span>`);
  } catch (e) { $("atklog").innerHTML = `<span class="no">Request failed: ${esc(e.message)}</span>`; }
  b.disabled = false;
}));
load();
