/**
 * Proves the relayer's window is SCOPED (allowedTargets = our contracts only, chain v3.2.3+):
 *  - a call to one of our contracts is admitted
 *  - a plain transfer to an address outside the list is refused
 *  - contract creation is refused
 * Run while the scoped attacker/relayer window is live (`npm run setup -- window-attacker`).
 */
import { parseEther, type Address } from "viem";
import { pub, wallet, deployer, victim, loadDeployments, c, step } from "./lib.ts";

const d = loadDeployments();
const R = deployer(), w = wallet(R);
const why = (e: unknown) => {
  const m = (e as Error).message;
  return (m.match(/(EVM authoris[^\n]*|allowed[^\n]*|target[^\n]*|contract creation[^\n]*|window[^\n]*)/i)?.[0] ?? m.split("\n")[0]).slice(0, 180);
};

step("in scope: PQPermitToken is in allowedTargets (the permitPQ tx from demo:pq landed through this window)");
try {
  await pub.estimateGas({ account: R, to: d.contracts.PQPermitToken as Address, data: "0x18160ddd" }); // totalSupply()
  console.log(c.green("  admitted"));
} catch (e) { console.log(c.red(`  refused?! ${why(e)}`)); }

step("out of scope: native transfer to V (not in allowedTargets)");
try {
  const h = await w.sendTransaction({ to: victim().address, value: parseEther("0.001"), gas: 21_000n });
  console.log(c.red(`  accepted?! ${h}`));
} catch (e) { console.log(`  ${c.green("REFUSED")}: ${c.dim(why(e))}`); }

step("out of scope: contract creation");
try {
  const h = await w.sendTransaction({ data: "0x6080604052348015600f57600080fd5b50603f80601d6000396000f3fe", gas: 200_000n });
  console.log(c.red(`  accepted?! ${h}`));
} catch (e) { console.log(`  ${c.green("REFUSED")}: ${c.dim(why(e))}`); }
