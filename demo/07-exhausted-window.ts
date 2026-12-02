/**
 * The precise residual gap. V opens a window for ONE tx (maxTxs=1) and uses it. The window is now
 * exhausted: V's account cannot send anything more, not even with the classical key. Does
 * in-contract ecrecover still accept V's classical signature until the window's blocks run out?
 */
import { parseEther, type Address } from "viem";
import { pub, wallet, victim, attacker, tokenAbi, loadDeployments, signPermit, recordTx, revertReason, fmt, c, step, txLine } from "./lib.ts";
import { actor, openWindow, closeWindow, windowStatus } from "./qore.ts";

const d = loadDeployments();
const V = victim(), A = attacker();
const token = d.contracts.VulnerableToken as Address;
const show = async (label: string) => {
  const w = await windowStatus(actor("VICTIM"));
  console.log(`  ${label}: live=${w.live} remainingTxs=${w.remainingTxs} remainingBlocks=${w.remainingBlocks}`);
  return w;
};

step("V opens a 1-tx window (ML-DSA-signed) to do ONE thing");
const ho = await openWindow(actor("VICTIM"), 600, 1, "5000000", [token]); // scoped to this token only
console.log(`  open: ${c.cyan(ho)}`); recordTx("exhaust_openWindowVictim", ho);
await show("window");

step("V uses its one tx (a normal transfer of 1 token)");
const nonce = await pub.getTransactionCount({ address: V.address, blockTag: "pending" });
const hv = await wallet(V).writeContract({ address: token, abi: tokenAbi, functionName: "transfer", args: [V.address, parseEther("1")], nonce });
await pub.waitForTransactionReceipt({ hash: hv }); txLine("V's tx", hv); recordTx("exhaust_victimTx", hv);
await show("window");

step("attacker tries to send as V with the classical key (window exhausted)");
try {
  await wallet(V).writeContract({ address: token, abi: tokenAbi, functionName: "transfer", args: [A.address, 1n], gas: 100_000n });
  console.log(c.red("  accepted?!"));
} catch (e) { console.log(c.green("  refused: ") + c.dim(((e as Error).message.match(/(exhausted[^\n]*|no open EVM[^\n]*|does not admit[^\n]*)/i)?.[0] ?? (e as Error).message.split("\n")[0]).slice(0, 160))); }

step("attacker signs a permit as V (classical key only) and relays it from A");
const bv = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [V.address] });
const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
const p = await signPermit(token, A.address, bv, deadline);
const args = [p.owner, A.address, bv, deadline, p.v, p.r, p.s] as const;
let drained = false;
try {
  await pub.simulateContract({ account: A, address: token, abi: tokenAbi, functionName: "permit", args });
  const h1 = await wallet(A).writeContract({ address: token, abi: tokenAbi, functionName: "permit", args });
  await pub.waitForTransactionReceipt({ hash: h1 }); txLine("permit", h1); recordTx("exhaust_attackPermit", h1);
  const h2 = await wallet(A).writeContract({ address: token, abi: tokenAbi, functionName: "transferFrom", args: [V.address, A.address, bv] });
  await pub.waitForTransactionReceipt({ hash: h2 }); txLine("transferFrom", h2); recordTx("exhaust_attackTransferFrom", h2);
  drained = true;
} catch (e) { console.log(`  permit refused: ${c.green(revertReason(e))}`); }
const after = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [V.address] });
console.log(drained ? c.red(`\n  V ${fmt(bv)} -> ${fmt(after)}: DRAINED through an EXHAUSTED window. V's account could not send, but its classical signature still counted.`)
                    : c.green(`\n  V keeps ${fmt(after)}: QoreChain's gate also covers exhausted windows.`));

step("close V's window");
const hc = await closeWindow(actor("VICTIM")).catch((e) => `close failed: ${e}`);
console.log(`  ${hc}`); recordTx("exhaust_closeWindowVictim", String(hc));
