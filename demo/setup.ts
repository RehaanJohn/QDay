/**
 * Testnet setup without the qorechaind CLI.
 *
 *   npx tsx demo/setup.ts init             create fresh test identities in .env (refuses to overwrite)
 *   npx tsx demo/setup.ts status           addresses, QOR balance, PQC key, EVM window
 *   npx tsx demo/setup.ts register         register ML-DSA-87 for victim + attacker (first tx of each account)
 *   npx tsx demo/setup.ts window-attacker  open EVM window for the attacker (deploy + attack txs)
 *   npx tsx demo/setup.ts window-victim    open a SHORT window for the victim (legit flow 04)
 *   npx tsx demo/setup.ts close-victim     close the victim's window again
 *
 * Funding is manual: https://dashboard.qorechain.io/faucet with the qor1 addresses from `status`.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { actor, balanceUqor, pqcStatus, registerPqcKey, openWindow, closeWindow, windowStatus } from "./qore.ts";
import { recordTx, c, step } from "./lib.ts";

const cmd = process.argv[2] ?? "status";
const ENV = resolve(import.meta.dirname, "../.env");
const who = ["VICTIM", "ATTACKER"] as const;

if (cmd === "init") {
  const cur = existsSync(ENV) ? readFileSync(ENV, "utf8") : readFileSync(resolve(import.meta.dirname, "../.env.example"), "utf8");
  if (/^(VICTIM|ATTACKER)_PQC_SECRET=0x/m.test(cur)) { console.log(c.red(".env already has identities; not overwriting.")); process.exit(1); }
  let out = cur;
  for (const n of who) {
    const set = (k: string, v: string) => { out = new RegExp(`^${k}=.*$`, "m").test(out) ? out.replace(new RegExp(`^${k}=.*$`, "m"), `${k}=${v}`) : out + `\n${k}=${v}`; };
    set(`${n}_PK`, "0x" + randomBytes(32).toString("hex"));
    set(`${n}_PQC_SECRET`, "0x" + randomBytes(32).toString("hex"));
  }
  writeFileSync(ENV, out.trimEnd() + "\n", { mode: 0o600 });
  console.log(c.green("wrote fresh TEST identities to .env (gitignored). Now: npx tsx demo/setup.ts status"));
  process.exit(0);
}

const fmtQ = (u: bigint) => `${(Number(u) / 1e6).toLocaleString()} QOR`;

if (cmd === "status") {
  for (const n of who) {
    const a = actor(n);
    step(`${n}`);
    console.log(`  qor1 : ${c.cyan(a.cosmos)}\n  0x   : ${a.evm}`);
    console.log(`  bal  : ${fmtQ(await balanceUqor(a.cosmos))}`);
    const p = await pqcStatus(a.cosmos);
    console.log(`  PQC  : ${p.registered ? c.green("REGISTERED") : c.dim("not registered")} ${c.dim(JSON.stringify(p.body).slice(0, 100))}`);
    const w = await windowStatus(a).catch((e) => ({ err: String(e) }));
    console.log(`  EVM window: ${c.dim(JSON.stringify(w, (_, v) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 160))}`);
  }
} else if (cmd === "register") {
  for (const n of who) {
    const a = actor(n);
    step(`register ML-DSA-87 for ${n} ${a.cosmos}`);
    if ((await pqcStatus(a.cosmos)).registered) { console.log(c.dim("  already registered")); continue; }
    if ((await balanceUqor(a.cosmos)) === 0n) { console.log(c.red(`  no QOR, fund ${a.cosmos} at the faucet first`)); continue; }
    const h = await registerPqcKey(a);
    console.log(`  tx ${c.cyan(h)}`);
    recordTx(`registerPqcKey${n[0] + n.slice(1).toLowerCase()}`, h);
  }
} else if (cmd === "window-attacker") {
  const h = await openWindow(actor("ATTACKER"), 7200, 60, "50000000"); // ~2h, 60 txs, 50 QOR incl. fees
  console.log(`attacker window opened: ${c.cyan(h)}`);
  recordTx("openWindowAttacker", h);
} else if (cmd === "window-victim") {
  const h = await openWindow(actor("VICTIM"), 600, 2, "5000000"); // ~10 min, 2 txs
  console.log(`victim window opened (PQ-signed): ${c.cyan(h)}`);
  recordTx("openWindowVictim", h);
} else if (cmd === "close-victim") {
  const h = await closeWindow(actor("VICTIM"));
  console.log(`victim window closed: ${c.cyan(h)}`);
  recordTx("closeWindowVictim", h);
} else {
  console.log("unknown command; see header of demo/setup.ts");
}
