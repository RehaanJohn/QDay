/**
 * QoreGap local dApp UI. `npm run dev` -> http://localhost:5173
 * Binds to 127.0.0.1 only: the server holds the TEST keys from .env (owner's ML-DSA key, relayer key)
 * and plays both roles so the flow can be shown in a browser. Without .env the page is read-only.
 */
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { resolve, extname, normalize, sep } from "node:path";
import { mldsa87 } from "@qorechain/pqc";
import { decodeFunctionData, decodeFunctionResult, encodeFunctionData, hexToBytes, parseAbi, parseEther, toHex, type Address, type Hex } from "viem";
import { pub, wallet, victim, attacker, deployer, tokenAbi, pqcStatusAbi, PQC_KEY_STATUS, loadDeployments, signPermit, revertReason, EXPLORER } from "../demo/lib.ts";

const PORT = Number(process.env.UI_PORT ?? 5173);
const UI = resolve(import.meta.dirname);
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".mjs": "text/javascript", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
/** Static file inside `root` only (no path traversal). */
function staticFile(root: string, rel: string) {
  const f = normalize(resolve(root, "." + sep + rel));
  if (!f.startsWith(root + sep) || !existsSync(f) || !statSync(f).isFile() || f.endsWith(".ts")) return null;
  return { body: readFileSync(f), type: TYPES[extname(f)] ?? "application/octet-stream" };
}
const abi = [...tokenAbi, ...parseAbi([
  "function pqPermitMessage(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline) view returns (bytes)",
  "function permitPQ(address owner,address spender,uint256 value,uint256 deadline,bytes pqSignature)",
  "error InvalidPQSignature(address owner)", "error PQKeyNotRegistered(address owner)", "error PQPrecompileUnavailable()",
])];
const d = () => loadDeployments();
const hasKeys = () => { try { victim(); deployer(); return true; } catch { return false; } };
const addrs = () => {
  const dd = d();
  return hasKeys()
    ? { V: victim().address, R: deployer().address, A: attacker().address }
    : { V: dd.accounts.victim as Address, R: dd.accounts.deployer as Address, A: dd.accounts.attacker as Address };
};

async function pqKey(a: Address) {
  const r = await pub.call({ to: PQC_KEY_STATUS, data: encodeFunctionData({ abi: pqcStatusAbi, functionName: "pqcKeyStatus", args: [a] }) });
  if (!r.data || r.data === "0x") return { registered: false, note: "precompile inactive" };
  const [registered, alg, pk, pop] = decodeFunctionResult({ abi: pqcStatusAbi, functionName: "pqcKeyStatus", data: r.data });
  return { registered, alg, pubkeyBytes: (pk.length - 2) / 2, possessionProven: pop, pubkeyHead: pk.slice(0, 18) };
}
async function windowOf(who: "VICTIM" | "ATTACKER") {
  if (!hasKeys()) return null;
  const { actor, windowStatus } = await import("../demo/qore.ts");
  return windowStatus(actor(who)).catch(() => null);
}

async function state() {
  const dd = d(), { V, R } = addrs(), pq = dd.contracts.PQPermitToken as Address;
  const [vKey, rKey, allowance, nonce, vBal, vWin, rWin, block] = await Promise.all([
    pqKey(V), pqKey(R),
    pub.readContract({ address: pq, abi, functionName: "allowance", args: [V, R] }),
    pub.readContract({ address: pq, abi, functionName: "nonces", args: [V] }),
    pub.readContract({ address: pq, abi, functionName: "balanceOf", args: [V] }),
    windowOf("VICTIM"), windowOf("ATTACKER"), pub.getBlockNumber(),
  ]);
  return { hasKeys: hasKeys(), explorer: EXPLORER, V, R, contracts: dd.contracts, txs: dd.txs, vKey, rKey, allowance, nonce, vBal, vWin, rWin, block };
}

async function pqPermit(valueStr: string) {
  const { V, R } = addrs(), pq = d().contracts.PQPermitToken as Address;
  const { loadVictimPqKey } = await import("../demo/pqkey.ts");
  const value = parseEther(valueStr || "1"), deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const nonce = await pub.readContract({ address: pq, abi, functionName: "nonces", args: [V] });
  const message = await pub.readContract({ address: pq, abi, functionName: "pqPermitMessage", args: [V, R, value, nonce, deadline] });
  const t0 = Date.now();
  const sig = mldsa87.sign(await loadVictimPqKey(V), hexToBytes(message));
  const signMs = Date.now() - t0;
  const steps: string[] = [
    `owner signs offline: ML-DSA-87 over "qoregap-permit-v1|" || digest (${hexToBytes(message).length} bytes) -> ${sig.length}-byte signature in ${signMs} ms`,
    `owner sends nothing. Relayer ${R.slice(0, 10)}… submits permitPQ(owner, spender, ${valueStr}, deadline, sig)`,
  ];
  try {
    const h = await wallet(deployer()).writeContract({ address: pq, abi, functionName: "permitPQ", args: [V, R, value, deadline, toHex(sig)] });
    const rc = await pub.waitForTransactionReceipt({ hash: h });
    steps.push(`on-chain: 0x…0a02 fetched V's registered key, 0x…0a01 verified the signature. status=${rc.status}, gas=${rc.gasUsed}`);
    return { ok: rc.status === "success", hash: h, steps };
  } catch (e) {
    const m = (e as Error).message;
    steps.push(/window/i.test(m) ? `relayer's EVM window is closed or used up. Run: npm run setup -- window-attacker` : `failed: ${revertReason(e)}`);
    return { ok: false, steps };
  }
}

async function forged() {
  const { V, A } = addrs(), pq = d().contracts.PQPermitToken as Address;
  const value = parseEther("1000"), deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const nonce = await pub.readContract({ address: pq, abi, functionName: "nonces", args: [V] });
  const message = await pub.readContract({ address: pq, abi, functionName: "pqPermitMessage", args: [V, A, value, nonce, deadline] });
  const sig = mldsa87.sign(mldsa87.keygen().secretKey, hexToBytes(message));
  try {
    await pub.simulateContract({ account: A, address: pq, abi, functionName: "permitPQ", args: [V, A, value, deadline, toHex(sig)] });
    return { blocked: false, reason: "simulation succeeded?!" };
  } catch (e) { return { blocked: true, reason: revertReason(e), steps: ["attacker signs with an ML-DSA key that is NOT V's registered key", "permitPQ simulated on testnet (no tx sent)"] }; }
}

async function classical(tokenName: string) {
  const { V, A } = addrs(), token = d().contracts[tokenName] as Address;
  if (!token) return { blocked: true, reason: `unknown token ${tokenName}` };
  const bal = await pub.readContract({ address: token, abi, functionName: "balanceOf", args: [V] });
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const p = await signPermit(token, A, bal, deadline);
  try {
    await pub.simulateContract({ account: A, address: token, abi, functionName: "permit", args: [p.owner, A, bal, deadline, p.v, p.r, p.s] });
    return { blocked: false, reason: "permit would succeed: V's window must be live" };
  } catch (e) {
    return { blocked: true, reason: revertReason(e), steps: [`attacker signs an ERC-2612 permit as V with V's stolen secp256k1 key (all ${Number(bal) / 1e18} tokens)`, "permit simulated on testnet (no tx sent)"] };
  }
}

/** The two real signatures from testnet: the ML-DSA permitPQ and the blocked classical permit. */
let sigCache: unknown = null;
async function signatures() {
  if (sigCache) return sigCache;
  const txs = d().txs as Record<string, string>;
  const pqTx = await pub.getTransaction({ hash: txs.pqPermit as Hex });
  const pq = decodeFunctionData({ abi, data: pqTx.input });
  const clTx = await pub.getTransaction({ hash: (txs.attackVulnerableWindowClosed ?? txs.attackGatedRevert) as Hex });
  const cl = decodeFunctionData({ abi, data: clTx.input });
  const [, , , , v, r, s] = cl.args as readonly [Address, Address, bigint, bigint, number, Hex, Hex];
  sigCache = {
    mldsa: { tx: txs.pqPermit, hex: (pq.args as readonly unknown[])[4] as Hex },
    ecdsa: { tx: clTx.hash, hex: (r + s.slice(2) + v.toString(16).padStart(2, "0")) as Hex },
  };
  return sigCache;
}

const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
const body = (req: import("node:http").IncomingMessage) => new Promise<any>((ok) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch { ok({}); } }); });

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    if (!url.pathname.startsWith("/api/")) {
      const f = staticFile(UI, url.pathname === "/" ? "index.html" : url.pathname.slice(1));
      if (!f) { res.writeHead(404); return res.end("not found"); }
      res.writeHead(200, { "content-type": f.type, "cache-control": "no-cache" }); return res.end(f.body);
    }
    let out: unknown;
    if (url.pathname === "/api/state") out = await state();
    else if (url.pathname === "/api/signatures") out = await signatures();
    else if (req.method === "POST" && !hasKeys()) out = { ok: false, blocked: false, reason: "read-only: no .env keys on this machine", steps: [] };
    else if (url.pathname === "/api/pq-permit" && req.method === "POST") out = await pqPermit((await body(req)).value);
    else if (url.pathname === "/api/forged" && req.method === "POST") out = await forged();
    else if (url.pathname === "/api/classical" && req.method === "POST") out = await classical((await body(req)).token);
    else { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": "application/json" }); res.end(json(out));
  } catch (e) {
    res.writeHead(500, { "content-type": "application/json" }); res.end(json({ error: (e as Error).message.split("\n")[0] }));
  }
}).listen(PORT, "127.0.0.1", () => console.log(`QoreGap UI: http://localhost:${PORT}${hasKeys() ? "" : "  (read-only: no .env)"}`));
