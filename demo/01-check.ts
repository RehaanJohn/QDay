/**
 * Preflight: show both accounts' QOR balance, PQ-key status (via QoreChain's PQC Key Status
 * precompile 0x...0a02, testnet only) and token balances. Proves V really has an ML-DSA key.
 */
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { pub, victim, attacker, pqcStatusAbi, PQC_KEY_STATUS, tokenAbi, loadDeployments, fmt, c, step } from "./lib.ts";

const d = loadDeployments();
for (const [label, acct] of [["Victim V", victim()], ["Attacker A", attacker()]] as const) {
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
