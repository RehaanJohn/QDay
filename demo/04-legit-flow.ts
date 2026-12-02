/**
 * Legit flow: V (who holds the ML-DSA key, so can open an EVM window) registers consent for
 * a specific permit digest. Then a relayer submits the permit and it works.
 * Requires an open EVM authorisation window for V (see docs/runbook.md).
 */
import { parseEther, type Address } from "viem";
import { pub, wallet, victim, deployer, tokenAbi, loadDeployments, signPermit, recordTx, fmt, c, step, txLine } from "./lib.ts";

const d = loadDeployments();
const token = d.contracts.GatedToken as Address;
const V = victim(), spender = deployer(); // stand-in for a dApp / relayer
const value = parseEther("100");
const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);

step("V signs a permit for the dApp (100 tokens)");
const p = await signPermit(token, spender.address, value, deadline);
const digest = await pub.readContract({ address: token, abi: tokenAbi, functionName: "permitDigest", args: [V.address, spender.address, value, p.nonce, deadline] });
console.log(c.dim(`  digest ${digest}`));

step("V registers consent: a normal tx from V, accepted only because V's ML-DSA key opened its EVM window");
const h1 = await wallet(V).writeContract({ address: token, abi: tokenAbi, functionName: "registerConsent", args: [digest] });
await pub.waitForTransactionReceipt({ hash: h1 });
txLine("registerConsent", h1);
recordTx("registerConsent", h1);

step("relayer submits the permit");
const h2 = await wallet(spender).writeContract({ address: token, abi: tokenAbi, functionName: "permit", args: [p.owner, spender.address, value, deadline, p.v, p.r, p.s] });
const rc = await pub.waitForTransactionReceipt({ hash: h2 });
txLine(`permit (status=${rc.status})`, h2);
recordTx("legitPermit", h2);
const a = await pub.readContract({ address: token, abi: tokenAbi, functionName: "allowance", args: [V.address, spender.address] });
console.log(`\n  allowance(V, dApp) = ${c.green(fmt(a))}  (the fix stays usable: two steps, no gasless)`);
