/**
 * Load the victim's ML-DSA-87 secret key and prove it matches the key registered on-chain.
 * Sources (first match wins):  VICTIM_PQ_SK=<hex>   or   VICTIM_PQ_SK_FILE=<path, e.g. ~/.qorechaind/pqc/victim-mldsa.dilithium>
 * The file format of `qorechaind tx pqc gen-key` is not documented, so we try: raw/hex secret key (4896 B),
 * a 32-byte seed, or sk||pk / pk||sk, and keep whichever verifies against the on-chain pubkey.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { mldsa87 } from "@qorechain/pqc";
import { decodeFunctionResult, encodeFunctionData, hexToBytes, toHex, type Address } from "viem";
import { pub, pqcStatusAbi, PQC_KEY_STATUS } from "./lib.ts";

const SK = 4896, PK = 2592;

export async function onchainPqPubkey(who: Address): Promise<Uint8Array> {
  const r = await pub.call({ to: PQC_KEY_STATUS, data: encodeFunctionData({ abi: pqcStatusAbi, functionName: "pqcKeyStatus", args: [who] }) });
  if (!r.data || r.data === "0x") throw new Error("PQC Key Status precompile returned empty (inactive?)");
  const [registered, , pk] = decodeFunctionResult({ abi: pqcStatusAbi, functionName: "pqcKeyStatus", data: r.data });
  if (!registered) throw new Error(`${who} has no registered PQ key`);
  return hexToBytes(pk);
}

function rawBytes(): Uint8Array {
  if (process.env.VICTIM_PQ_SK) return hexToBytes(`0x${process.env.VICTIM_PQ_SK.replace(/^0x/, "")}`);
  const f = process.env.VICTIM_PQ_SK_FILE?.replace(/^~/, homedir());
  if (!f) throw new Error("set VICTIM_PQ_SK or VICTIM_PQ_SK_FILE in .env");
  const buf = new Uint8Array(readFileSync(f));
  const txt = new TextDecoder().decode(buf).trim();
  if (/^(0x)?[0-9a-fA-F]+$/.test(txt)) return hexToBytes(`0x${txt.replace(/^0x/, "")}`);
  if (txt.startsWith("{")) {
    const j = JSON.parse(txt);
    const v = j.secret_key ?? j.secretKey ?? j.private_key ?? j.privateKey ?? j.priv_key ?? j.sk ?? j.key;
    if (typeof v === "string") return /^(0x)?[0-9a-f]+$/i.test(v) ? hexToBytes(`0x${v.replace(/^0x/, "")}`) : new Uint8Array(Buffer.from(v, "base64"));
  }
  return buf;
}

export async function loadVictimPqKey(victim: Address): Promise<Uint8Array> {
  const onchain = await onchainPqPubkey(victim);
  if (process.env.VICTIM_PQC_SECRET) { // SDK setup path (demo/setup.ts)
    const { actor } = await import("./qore.ts");
    const sk = actor("VICTIM").pqc.secretKey;
    const probe = new TextEncoder().encode("qoregap-key-check");
    if (mldsa87.verify(onchain, probe, mldsa87.sign(sk, probe))) { console.log(`  ML-DSA key loaded (SDK), matches on-chain pubkey ${toHex(onchain.slice(0, 8))}…`); return sk; }
    throw new Error("VICTIM_PQC_SECRET key does not match V's on-chain ML-DSA pubkey");
  }
  const b = rawBytes();
  const candidates: [string, Uint8Array][] = [];
  if (b.length === SK) candidates.push(["raw sk", b]);
  if (b.length === 32) candidates.push(["seed", mldsa87.keygen(b).secretKey]);
  if (b.length === SK + PK) candidates.push(["sk||pk", b.slice(0, SK)], ["pk||sk", b.slice(PK)]);
  if (b.length > SK) candidates.push(["tail sk", b.slice(b.length - SK)], ["head sk", b.slice(0, SK)]);
  const probe = new TextEncoder().encode("qoregap-key-check");
  for (const [label, sk] of candidates) {
    try {
      if (mldsa87.verify(onchain, probe, mldsa87.sign(sk, probe))) { console.log(`  ML-DSA key loaded (${label}), matches on-chain pubkey ${toHex(onchain.slice(0, 8))}…`); return sk; }
    } catch {}
  }
  throw new Error(`could not derive a secret key matching V's on-chain ML-DSA pubkey from ${b.length} bytes; send the key file layout to Person A`);
}
