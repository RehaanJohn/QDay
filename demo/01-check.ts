/**
 * Preflight: show both accounts' QOR balance, PQ-key status (via QoreChain's PQC Key Status
 * precompile 0x...0a02, testnet only) and token balances. Proves V really has an ML-DSA key.
 * Read-only and needs NO keys: addresses come from .env if present, else deployments/testnet.json.
 */
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { type Address } from "viem";
import { pub, victim, attacker, pqcStatusAbi, PQC_KEY_STATUS, tokenAbi, loadDeployments, fmt, c, step } from "./lib.ts";

const d = loadDeployments();
const addr = (f: () => { address: Address }, fallback: string) => { try { return f(); } catch { return { address: fallback as Address }; } };
for (const [label, acct] of [["Victim V", addr(victim, d.accounts.victim)], ["Attacker A", addr(attacker, d.accounts.attacker)]] as const) {
  step(`${label}  ${acct.address}`);
  console.log(`  QOR balance : ${fmt(await pub.getBalance({ address: acct.address }))}`);
  try {
    const data = await pub.call({ to: PQC_KEY_STATUS, data: encodeFunctionData({ abi: pqcStatusAbi, functionName: "pqcKeyStatus", args: [acct.address] }) });
    if (!data.data || data.data === "0x") console.log(c.dim("  PQ key      : precompile inactive / empty return"));
    else {
      const [registered, alg, pk, pop] = decodeFunctionResult({ abi: pqcStatusAbi, functionName: "pqcKeyStatus", data: data.data });
      console.log(`  PQ key      : ${registered ? c.green("REGISTERED") : c.red("none")}  alg=${alg}  pubkey=${(pk.length - 2) / 2}B  possessionProven=${pop}`);
    }
  } catch (e) { console.log(c.dim(`  PQ key      : query failed (${(e as Error).message.split("\n")[0]})`)); }
  for (const [n, addr] of Object.entries(d.contracts))
    console.log(`  ${n.padEnd(16)}: ${fmt(await pub.readContract({ address: addr as `0x${string}`, abi: tokenAbi, functionName: "balanceOf", args: [acct.address] }))}`);
}

// proof of the gasless PQ permit (README table A): V never sent a tx to this token, yet the allowance exists
const pq = d.contracts.PQPermitToken as Address;
const V = addr(victim, d.accounts.victim).address, R = d.accounts.deployer as Address;
step(`PQPermitToken ${pq}`);
const allowance = await pub.readContract({ address: pq, abi: tokenAbi, functionName: "allowance", args: [V, R] });
const nonce = await pub.readContract({ address: pq, abi: tokenAbi, functionName: "nonces", args: [V] });
console.log(`  allowance(V, relayer) = ${c.green(fmt(allowance))}  nonce(V) = ${nonce}  (set by permitPQ, ML-DSA verified on-chain)`);
console.log(c.dim(`  the permitPQ tx was sent by the relayer, not V: ${d.txs.pqPermit}`));
