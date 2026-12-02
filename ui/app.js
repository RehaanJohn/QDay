/* QoreGap console. Every view is a command; the pitch, its wire diagrams and the testnet demo all print here. */
const $ = (id) => document.getElementById(id);
const out = $("out"), screen = $("screen"), input = $("cmd"), form = $("prompt");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));
const short = (a) => (a && a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a ?? "");
const fmt = (n) => Number(n).toLocaleString("en");
const tok = (x) => (Number(BigInt(x)) / 1e18).toLocaleString("en");
let EXP = "https://explore.qore.network/tx/", S = null;
const txa = (h, label) => `<a href="${EXP}${esc(h)}" target="_blank" rel="noopener">${esc(label ?? short(h))}</a>`;

/* ---------- printing ---------- */
const scroll = () => (screen.scrollTop = screen.scrollHeight);
function line(html = "", cls = "") { const d = document.createElement("div"); d.className = "ln " + cls; d.innerHTML = html; out.appendChild(d); scroll(); return d; }
async function say(lines, gap = 14) { for (const l of lines) { Array.isArray(l) ? line(l[0], l[1]) : line(l); await sleep(gap); } }
function block(text, cls = "pre") { return line(paint(esc(text)), "pre " + cls); }
async function spin(el, label, promise) {
  const f = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"; let i = 0;
  const t = setInterval(() => (el.innerHTML = `<span class="g">${f[i++ % f.length]}</span> ${label}`), 80);
  try { return await promise; } finally { clearInterval(t); }
}
/* colour rules applied to escaped diagram text */
const RULES = [
  [/(✓|blocked|refused|BLOCKED|true)/g, "b"], [/(✗|drained)/g, "r"], [/([▶◀▼])/g, "g"],
  [/(0x…0a0[12])/g, "g"], [/(ML-DSA-87)/g, "w"],
];
const paint = (s) => RULES.reduce((a, [re, c]) => a.replace(re, `<span class="${c}">$1</span>`), s);

/* ---------- ASCII drawing helpers (so every box lines up) ---------- */
const box = (rows, w = Math.max(...rows.map((r) => r.length)) + 2) =>
  ["┌" + "─".repeat(w) + "┐", ...rows.map((r) => "│ " + r.padEnd(w - 2) + " │"), "└" + "─".repeat(w) + "┘"];
function hcat(...cols) {
  const h = Math.max(...cols.map((c) => c.length)), ws = cols.map((c) => Math.max(...c.map((l) => [...l].length)));
  return Array.from({ length: h }, (_, i) => cols.map((c, j) => { const l = c[i] ?? ""; return l + " ".repeat(ws[j] - [...l].length); }).join("")).join("\n");
}
function seq(lanes, msgs, gap = 20) {
  const xs = lanes.map((_, i) => 4 + i * gap), W = xs.at(-1) + 6, rows = [];
  const base = () => { const a = Array(W).fill(" "); xs.forEach((x) => (a[x] = "│")); return a; };
  const head = Array(W).fill(" "); lanes.forEach((n, i) => [...n].forEach((ch, k) => (head[Math.max(0, xs[i] - Math.floor(n.length / 2)) + k] = ch)));
  rows.push(head.join("").trimEnd(), base().join("").trimEnd());
  for (const [f, t, label, ret] of msgs) {
    const a = xs[f], b = xs[t], L = base();
    if (f === t) { [..."● " + label].forEach((ch, k) => (L[a + 2 + k] = ch)); rows.push(L.join("").trimEnd()); continue; }
    const lo = Math.min(a, b), hi = Math.max(a, b), lab = base();
    [...label].forEach((ch, k) => (lab[lo + 2 + k] = ch));
    for (let x = lo + 1; x < hi; x++) L[x] = ret ? "╌" : "─";
    if (b > a) L[hi - 1] = "▶"; else L[lo + 1] = "◀";
    rows.push(lab.join("").trimEnd(), L.join("").trimEnd());
  }
  rows.push(base().join("").trimEnd());
  return rows.join("\n");
}
function table(head, rows) {
  const ws = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)) + 2);
  const fmtRow = (r) => r.map((c, i) => " " + c.padEnd(ws[i] - 1)).join("│");
  return [fmtRow(head), ws.map((w) => "─".repeat(w)).join("┼"), ...rows.map(fmtRow)].join("\n");
}

/* ---------- the pitch: ten slides ---------- */
const SLIDES = [
  { t: "cover", r: () => {
    line(`<span class="tag">Build Before Q-Day</span> <span class="m">Post-Quantum dApp track</span>`);
    line(`<div class="huge">Qore<i>Gap</i></div>`);
    line(`<div class="big">Gasless token approvals for post-quantum accounts on QoreChain.</div>`);
    line(`<span class="m">ML-DSA-87 · diana testnet · EVM chain 9800 · live demo below</span>`);
  } },
  { t: "problem", r: () => {
    line(`<div class="big">Signatures checked <span class="g">inside a contract</span> never pass through the account's PQ lock.</div>`);
    const A = box(["owner's ECDSA key", "recovered on Q-Day"]);
    const arrow = ["", "    permit sig     ", "  ───────────────▶ ", "    (offline)      "];
    const B = box(["token.permit()", "ecrecover(sig) == owner ?"]);
    const top = hcat(A, arrow, B), cx = [...A[0]].length + 19 + Math.floor([...B[0]].length / 2);
    const pad = (s, at) => " ".repeat(Math.max(0, at)) + s;
    block([
      top,
      pad("│", cx),
      pad("┌" + "─".repeat(20) + "┴" + "─".repeat(20) + "┐", cx - 21),
      pad("▼" + " ".repeat(41) + "▼", cx - 21),
      pad("before QoreChain v3.2.8".padEnd(40) + "since v3.2.8", cx - 31),
      pad("✗ allowance to attacker, drained".padEnd(40) + "✓ blocked unless the owner's window is live", cx - 31),
    ].join("\n"));
  } },
  { t: "the gate", r: () => {
    line(`<div class="big">QoreChain v3.2.8 closed it. We measured the gate with real transactions.</div>`);
    block(table(["owner's window", "tx sent as owner", "relayed classical permit"], [
      ["closed", "refused", "blocked · ECDSAInvalidSignature"],
      ["used up", "refused", "blocked"],
      ["live", "accepted, by design", "accepted, by design"],
    ]));
    line(`<span class="m">A classical key only counts inside a window its owner opened with their PQ key. The gate is sound.</span>`);
  } },
  { t: "the cost", r: () => {
    line(`<div class="big">So a classical permit now needs a window first. <span class="r">The owner transacts and pays.</span></div>`);
    block(seq(["owner", "QoreChain", "relayer", "token"], [
      [0, 1, "1 open EVM window · PQ-signed tx · owner pays gas ✗"],
      [0, 2, "2 sign permit · secp256k1, inside the window"],
      [2, 3, "3 permit(owner, …, sig)"],
    ]));
    line(`<span class="m">Step 1 is exactly what a gasless approval was supposed to remove.</span>`);
  } },
  { t: "solution", r: () => {
    line(`<div class="big">PQSignedPermit: the owner signs once with <span class="g">ML-DSA-87</span>, offline. Anyone relays it.</div>`);
    block(seq(["owner", "relayer", "permitPQ", "0x…0a02", "0x…0a01"], [
      [0, 1, "ML-DSA-87 sig · 4,627 B · offline"],
      [1, 2, "permitPQ(owner, spender, value, sig)"],
      [2, 3, "pqcKeyStatus(owner)"],
      [3, 2, "key 2,592 B ✓", true],
      [2, 4, "pqcVerify(key, sig, msg)"],
      [4, 2, "true ✓", true],
      [2, 2, "allowance set · owner sent 0 txs ✓"],
    ], 19));
    line(`<span class="m">msg = </span><span class="g">"qoregap-permit-v1|"</span><span class="m"> ‖ EIP-712 permit digest. The relayer uses its own PQ key and a scoped window.</span>`);
  } },
  { t: "attacks", r: () => {
    line(`<div class="big">Every attack we tried, and what stops it.</div>`);
    block(table(["attempt", "result", "what stops it"], [
      ["classical permit, plain token, window closed", "ECDSAInvalidSignature", "QoreChain's ecrecover gate"],
      ["classical permit on PQPermitToken", "NoPQConsent", "consent gate on the classical path"],
      ["permitPQ signed with another ML-DSA key", "InvalidPQSignature", "key read on-chain, 0x…0a01"],
      ["signature over the bare digest", "InvalidPQSignature", "domain prefix qoregap-permit-v1|"],
      ["replay, changed spender or amount", "InvalidPQSignature", "nonce + EIP-712 digest"],
      ["relayer sends elsewhere or deploys", "refused by the chain", "scoped window, allowedTargets"],
      ["precompile switched off", "PQPrecompileUnavailable", "fails closed"],
    ]));
    line(`Run three of them live: <button class="cmdlink" data-run="attack all">attack all</button>`);
  } },
  { t: "proof", r: () => {
    line(`<div class="big">Running on the QoreChain testnet today.</div>`);
    block([
      "  0         transactions sent by the owner",
      "  4,627 B   ML-DSA-87 signature, verified on-chain ✓",
      "  2,592 B   public key, read from 0x…0a02",
      "  27        Foundry tests passing",
      "  85/100    QCAI audit, stage 2 (75 at stage 1)",
    ].join("\n"));
    line(`permitPQ tx ${txa("0x988c41f23124463948dcb7b74ed28c7adba492078db1999b6e1f0b148c8a560d", "0x988c41f2…8a560d")} · see the bytes: <button class="cmdlink" data-run="sig">sig</button>`);
  } },
  { t: "adopt", r: () => {
    line(`<div class="big">One base contract to inherit.</div>`);
    line(`<span class="m">// Solidity</span>\n<span class="g">contract</span> MyToken <span class="g">is</span> ERC20, PQSignedPermit {\n  <span class="g">constructor</span>() ERC20(<span class="b">"My"</span>, <span class="b">"MY"</span>) ERC20Permit(<span class="b">"My"</span>) {}\n}\n\n<span class="m">// owner, offline</span>\nmsg = <span class="g">await</span> token.read.pqPermitMessage([owner, spender, value, nonce, deadline])\nsig = mldsa87.sign(pqSecretKey, msg)\n<span class="m">// anyone</span>\n<span class="g">await</span> token.write.permitPQ([owner, spender, value, deadline, sig])`, "pre");
    line(`<span class="m">Same ERC-2612 digest and nonce space. The classical permit stays consent-gated, so the token is safe on chains without QoreChain's gate too.</span>`);
  } },
  { t: "built on", r: () => {
    line(`<div class="big">Built on QoreChain, end to end.</div>`);
    block([
      "  PQC precompiles   0x…0a02 key status, 0x…0a01 ML-DSA verify, from Solidity",
      "  @qorechain/sdk    key registration with proof of possession, scoped EVM windows",
      "  @qorechain/pqc    ML-DSA-87 signing, checked against the live precompile",
      "  v3.2.8 gate       measured across closed, used-up and live windows",
      "  QCAI              two-stage audit of the contracts",
      "  qoregap-scan      finds in-contract signature paths that need migrating",
    ].join("\n"));
  } },
  { t: "limits & next", r: () => {
    line(`<div class="big">What it doesn't do yet.</div>`);
    block(hcat(
      ["limits", "", "· PQC precompiles are testnet-only", "· the relayer pays gas, needs its own", "  PQ key and window", "· wallets can't sign the message yet", "· DAI and Permit2 are immutable"],
      ["    "],
      ["next", "", "· wallet signing through QoreX", "· a PQ module for Permit2-style", "  universal approvals", "· an open relayer network, paid in", "  the token being approved", "· a mainnet activation proposal"],
    ));
    line(`<span class="g">End of the pitch.</span> Try it: <button class="cmdlink" data-run="permit 25">permit 25</button> · <button class="cmdlink" data-run="attack all">attack all</button>`);
  } },
];
let slide = -1, presenting = false;
function showSlide(n) {
  slide = Math.max(0, Math.min(SLIDES.length - 1, n));
  if (presenting) out.innerHTML = "";
  line(`<span class="rule">── ${String(slide + 1).padStart(2, "0")}/${SLIDES.length} ${SLIDES[slide].t} ${"─".repeat(60)}</span>`, "echo");
  SLIDES[slide].r();
  line(slide < SLIDES.length - 1 ? `<kbd>enter</kbd>next  <kbd>b</kbd>back  <kbd>1-9</kbd>jump  <kbd>q</kbd>quit` : `<kbd>b</kbd>back  <kbd>q</kbd>quit`, "hint");
  setPrompt(`pitch ${slide + 1}/${SLIDES.length}`);
  if (presenting) screen.scrollTop = 0; else scrollToLast();
}
function scrollToLast() { const echoes = out.querySelectorAll(".echo"); const e = echoes[echoes.length - 1]; if (e) screen.scrollTop = e.offsetTop - 16; }
function endPitch() { slide = -1; setPrompt(); if (presenting && document.fullscreenElement) document.exitFullscreen(); presenting = false; }
const setPrompt = (mode) => (form.querySelector(".ps2").textContent = mode ? `:~/${mode}$` : ":~$");

/* ---------- chain state ---------- */
async function getState() {
  try { const s = await (await fetch("/api/state")).json(); if (s.error) throw new Error(s.error); S = s; EXP = s.explorer || EXP; bar(); return s; }
  catch (e) { S = null; $("sBlock").textContent = "offline"; return { error: e.message }; }
}
function winText(w) {
  if (!w) return "needs .env keys";
  if (!w.found) return "no window";
  return w.live ? `window open, ${w.remainingTxs} txs left${(w.allowedTargets || []).length ? `, scoped to ${w.allowedTargets.length} contracts` : ""}` : "window closed";
}
function bar() {
  $("sBlock").textContent = `block ${fmt(S.block ?? 0)}`;
  $("sWin").textContent = `relayer ${winText(S.rWin)}`;
  $("sKeys").innerHTML = S.hasKeys ? `<span class="b">● live, test keys loaded</span>` : `<span class="m">○ read-only</span>`;
}
const keyText = (k) => (k?.registered ? `ML-DSA-87 key registered, ${fmt(k.pubkeyBytes)} B` : "no PQ key");

/* ---------- commands ---------- */
const CMDS = {
  help: { d: "list commands", f: async () => {
    const rows = [["pitch", "the ten-slide pitch, one slide per enter"], ["present", "the pitch full screen"], ["demo", "owner, relayer and token, read live"],
      ["permit <amount>", "sign with ML-DSA-87 and relay a real permitPQ"], ["attack all", "classical | gated | forged, simulated on testnet"],
      ["sig", "the real 4,627-byte signature from the chain"], ["evidence", "every contract and tx on diana"], ["slide <n>", "jump to a slide"], ["clear", "clear the screen"]];
    for (const [c, d] of rows) line(`  <button class="cmdlink" data-run="${esc(c.replace(" <amount>", " 25"))}">${esc(c)}</button>${" ".repeat(Math.max(2, 18 - c.length))}<span class="m">${esc(d)}</span>`, "pre");
    line(`<span class="m">Keys: 1-6 run the dock when the prompt is empty, ↑ ↓ history, tab completes.</span>`, "hint");
  } },
  pitch: { d: "the pitch", f: async () => showSlide(0) },
  slide: { f: async (a) => showSlide((parseInt(a[0], 10) || 1) - 1) },
  present: { f: async () => { presenting = true; try { await document.documentElement.requestFullscreen?.(); } catch {} showSlide(Math.max(0, slide)); } },
  clear: { f: async () => { out.innerHTML = ""; } },
  demo: { f: async () => {
    const l = line(""); const s = await spin(l, "reading diana…", getState()); l.remove();
    if (s.error) return line(`<span class="r">✗ ${esc(s.error)}</span> <span class="m">Start the server with npm run dev.</span>`);
    block([
      `owner    ${s.V}`, `         ${keyText(s.vKey)} · ${winText(s.vWin)} · ${tok(s.vBal)} PQP`,
      `relayer  ${s.R}`, `         ${keyText(s.rKey)} · ${winText(s.rWin)}`,
      `token    PQPermitToken ${s.contracts.PQPermitToken}`,
      `         allowance owner → relayer: ${tok(s.allowance)} PQP · nonce ${s.nonce}`,
    ].join("\n"));
    line(s.hasKeys ? `Next: <button class="cmdlink" data-run="permit 25">permit 25</button> sends a real tx. <button class="cmdlink" data-run="attack all">attack all</button> simulates three attacks.`
      : `<span class="m">Read-only (no test keys in .env): permit is off, attacks still simulate.</span> <button class="cmdlink" data-run="attack all">attack all</button>`);
  } },
  permit: { f: async (a) => {
    const v = a[0] || "25";
    if (!/^\d+(\.\d+)?$/.test(v)) return line(`<span class="r">✗ amount must be a number, like permit 25</span>`);
    const before = S ?? (await getState());
    line(`<span class="m">owner signs offline with</span> <span class="w">ML-DSA-87</span><span class="m">, relayer submits permitPQ for ${esc(v)} PQP</span>`);
    const l = line("");
    let r;
    try { r = await spin(l, "signing, relaying, waiting for the block…", fetch("/api/pq-permit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value: v }) }).then((x) => x.json())); }
    catch (e) { l.innerHTML = `<span class="r">✗ request failed: ${esc(e.message)}</span>`; return; }
    l.remove();
    await say((r.steps || []).map((s) => `<span class="m">│</span> ${paint(esc(s))}`), 60);
    if (!r.ok) return line(`<span class="tag r">NOT APPROVED</span> ${esc(r.reason || r.error || "")}`);
    const after = await getState();
    line(`<span class="tag b">APPROVED</span> the owner sent nothing · ${txa(r.hash)}`);
    if (before && !before.error && !after.error) line(`<span class="m">allowance</span> ${tok(before.allowance)} → <span class="g">${tok(after.allowance)} PQP</span> <span class="m">· nonce ${before.nonce} → ${after.nonce}</span>`);
  } },
  attack: { f: async (a) => {
    const all = { classical: ["Classical permit, window closed, plain token", "/api/classical", { token: "VulnerableToken" }],
      gated: ["Classical permit on PQPermitToken", "/api/classical", { token: "PQPermitToken" }],
      forged: ["permitPQ signed with another ML-DSA key", "/api/forged", {}] };
    const which = !a[0] || a[0] === "all" ? Object.keys(all) : [a[0]];
    for (const k of which) {
      if (!all[k]) { line(`<span class="r">✗ unknown attack ${esc(k)}</span> <span class="m">try classical, gated, forged or all</span>`); continue; }
      const [name, path, body] = all[k];
      line(`<span class="r">▸ attacker:</span> ${esc(name)}`);
      const l = line("");
      try {
        const r = await spin(l, "simulating against testnet…", fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()));
        l.remove();
        await say((r.steps || []).map((s) => `<span class="m">│</span> ${esc(s)}`), 40);
        line(r.blocked ? `<span class="tag b">BLOCKED</span> ${esc(r.reason)}` : `<span class="tag r">CHECK</span> ${esc(r.reason || r.error)}`);
      } catch (e) { l.innerHTML = `<span class="r">✗ ${esc(e.message)}</span>`; }
    }
  } },
  sig: { f: async () => {
    const l = line(""); let s;
    try { s = await spin(l, "decoding the permitPQ tx input from diana…", fetch("/api/signatures").then((x) => x.json())); } catch (e) { s = { error: e.message }; }
    l.remove();
    if (s.error) return line(`<span class="r">✗ ${esc(s.error)}</span>`);
    const b = s.mldsa.hex.replace(/^0x/, "").match(/../g), e = s.ecdsa.hex.replace(/^0x/, "").match(/../g);
    line(`<span class="w">ML-DSA-87</span> signature from ${txa(s.mldsa.tx)} <span class="m">· ${fmt(b.length)} bytes</span>`);
    const el = line("", "hex"), per = 24, rows = [];
    for (let i = 0; i < b.length; i += per) rows.push(`<span class="off">${i.toString(16).padStart(4, "0")}</span>  ${b.slice(i, i + per).join(" ")}`);
    for (let i = 0; i < rows.length; i += reduced ? rows.length : 6) { el.innerHTML = rows.slice(0, i + 6).join("\n"); scroll(); await sleep(16); }
    line(`<span class="w">ECDSA</span> signature from ${txa(s.ecdsa.tx)} <span class="m">· ${e.length} bytes</span>`);
    line(e.join(" "), "hex");
    const W = 56;
    block(`ecdsa    ▏ ${e.length} B\nml-dsa   ${"█".repeat(W)} ${fmt(b.length)} B  (${Math.round(b.length / e.length)}×)`);
  } },
  evidence: { f: async () => {
    const s = S ?? (await getState());
    if (s.error) return line(`<span class="r">✗ ${esc(s.error)}</span>`);
    line(`<span class="g">contracts</span>`);
    for (const [k, v] of Object.entries(s.contracts)) line(`  ${esc(k.padEnd(28))}<span class="m">${esc(v)}</span>`, "pre");
    line(`<span class="g">transactions</span> <span class="m">(switch the explorer to Testnet)</span>`);
    for (const [k, v] of Object.entries(s.txs)) line(`  ${esc(k.padEnd(32))}${String(v).startsWith("0x") ? txa(v) : esc(short(v))}`, "pre");
  } },
};
const ALIAS = { "?": "help", ls: "help", deck: "pitch", state: "demo", status: "demo", signature: "sig", tx: "evidence", txs: "evidence", cls: "clear" };

/* ---------- the prompt ---------- */
let busy = false; const hist = []; let hi = 0; const queue = [];
async function run(raw, typed = false) {
  if (busy) { queue.push(raw); return; }
  raw = raw.trim();
  if (slide >= 0) {
    if (raw === "" || raw === "n" || raw === "next") return showSlide(slide + 1);
    if (raw === "b" || raw === "back") return showSlide(slide - 1);
    if (/^\d+$/.test(raw)) return showSlide(+raw - 1);
    if (raw === "q" || raw === "quit") { endPitch(); return line(`<span class="m">left the pitch</span>`); }
    endPitch();
  }
  if (!raw) return;
  hist.push(raw); hi = hist.length;
  line(`<span class="ps1">qoregap@diana</span><span class="ps2">:~$</span>${esc(raw)}`, "echo");
  const [c, ...args] = raw.split(/\s+/), name = ALIAS[c] ?? c;
  const cmd = CMDS[name];
  if (!cmd) return line(`<span class="r">✗ ${esc(c)}: command not found.</span> <span class="m">Type</span> <button class="cmdlink" data-run="help">help</button>`);
  busy = true; form.classList.add("busy"); markDock(name);
  try { await cmd.f(args); } catch (e) { line(`<span class="r">✗ ${esc(e.message)}</span>`); }
  busy = false; form.classList.remove("busy"); markDock(slide >= 0 ? "pitch" : null);
  if (queue.length) run(queue.shift());
  if (slide < 0) scroll();
  input.focus({ preventScroll: true });
}
function markDock(name) { document.querySelectorAll(".dock button").forEach((b) => b.classList.toggle("on", !!name && b.dataset.run.split(" ")[0] === name)); }
form.onsubmit = (e) => { e.preventDefault(); const v = input.value; input.value = ""; run(v, true); };
input.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" && hist.length) { e.preventDefault(); hi = Math.max(0, hi - 1); input.value = hist[hi]; }
  if (e.key === "ArrowDown") { e.preventDefault(); hi = Math.min(hist.length, hi + 1); input.value = hist[hi] ?? ""; }
  if (e.key === "Tab") { e.preventDefault(); const m = Object.keys(CMDS).filter((k) => k.startsWith(input.value)); if (m.length === 1) input.value = m[0] + " "; else if (m.length) line(`<span class="m">${m.join("   ")}</span>`); }
  if (e.key === "Escape" && slide >= 0) { endPitch(); }
  if (input.value === "" && slide < 0 && /^[1-6?]$/.test(e.key)) {
    e.preventDefault(); const btn = [...document.querySelectorAll(".dock button")].find((b) => b.querySelector("kbd")?.textContent === e.key); if (btn) run(btn.dataset.run);
  }
  if (input.value === "" && slide >= 0 && e.key === "ArrowRight") { e.preventDefault(); showSlide(slide + 1); }
  if (input.value === "" && slide >= 0 && e.key === "ArrowLeft") { e.preventDefault(); showSlide(slide - 1); }
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-run]");
  if (b) { e.preventDefault(); const c = b.dataset.run; if (c === "pitch" && slide >= 0) return showSlide(slide + 1); if (slide >= 0 && c !== "present") endPitch(); run(c); return; }
  if (!e.target.closest("a, button, input") && !getSelection().toString()) input.focus({ preventScroll: true });
});
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && presenting) { presenting = false; } });

/* ---------- boot ---------- */
(async function boot() {
  await say([
    `<span class="w">QoreGap 1.0</span> <span class="m">· post-quantum token approvals for QoreChain</span>`,
    `<span class="m">Build Before Q-Day · Post-Quantum dApp track</span>`, "",
  ], 40);
  const l = line(""); const s = await spin(l, "connecting to diana (EVM chain 9800)…", getState());
  if (s.error) l.innerHTML = `<span class="r">✗ demo server not reachable</span> <span class="m">· the pitch still works</span>`;
  else {
    l.innerHTML = `<span class="b">✓</span> connected to diana · block ${fmt(s.block ?? 0)}`;
    await say([
      `<span class="m">owner    </span>${short(s.V)}  ${esc(keyText(s.vKey))}`,
      `<span class="m">relayer  </span>${short(s.R)}  ${esc(winText(s.rWin))}`,
      `<span class="m">token    </span>PQPermitToken ${short(s.contracts.PQPermitToken)}`,
    ], 50);
  }
  line("");
  line(`<div class="big">A token permit signed with <span class="g">ML-DSA-87</span>, checked on-chain. The owner pays no gas; a recovered ECDSA key approves nothing.</div>`);
  line(`<kbd>1</kbd>pitch   <kbd>2</kbd>live demo   <kbd>3</kbd>sign a real permit   <kbd>?</kbd>help   <span class="m">or click the dock below</span>`, "hint");
  input.focus({ preventScroll: true });
})();
