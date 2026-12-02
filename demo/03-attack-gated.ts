/** Same attack against GatedToken (PQGatedPermit). The permit reverts with NoPQConsent. */
import { type Address } from "viem";
import { pub, wallet, victim, attacker, tokenAbi, loadDeployments, signPermit, recordTx, revertReason, fmt, c, step, txLine } from "./lib.ts";

const d = loadDeployments();
const token = d.contracts.GatedToken as Address;
const V = victim(), A = attacker();
const bv = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [V.address] });
console.log(c.bold(`GatedToken ${token}`) + `\n  V ${fmt(bv)}`);

step("A signs a permit as V offline (classical key only), same as before");
const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
const p = await signPermit(token, A.address, bv, deadline);
const args = [p.owner, A.address, bv, deadline, p.v, p.r, p.s] as const;

step("eth_call simulation");
try {
  await pub.simulateContract({ account: A, address: token, abi: tokenAbi, functionName: "permit", args });
  console.log(c.red("  simulation succeeded?!"));
} catch (e) { console.log(`  revert: ${c.green(revertReason(e))}`); }

step("broadcast anyway with explicit gas so the failed tx lands on-chain");
const h = await wallet(A).writeContract({ address: token, abi: tokenAbi, functionName: "permit", args, gas: 200_000n });
const rc = await pub.waitForTransactionReceipt({ hash: h });
txLine(`permit (status=${rc.status === "reverted" ? c.green("REVERTED") : c.red(rc.status)})`, h);
recordTx("attackGatedRevert", h);

const after = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [V.address] });
console.log(`\n  V ${c.green(fmt(after))}  ${c.green("SAFE. A classical signature alone no longer moves funds.")}`);
