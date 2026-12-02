/**
 * The gasless fix. V signs the permit with its ML-DSA-87 key (offline, no tx, no window).
 * A relayer submits permitPQ, and the contract verifies it on-chain against V's REGISTERED key
 * through QoreChain's PQC precompiles (0x0a02 key status, 0x0a01 verify).
 * Then the Q-Day attacker tries the same with a forged PQ signature -> InvalidPQSignature.
 */
import { mldsa87 } from "@qorechain/pqc";
import { parseEther, parseAbi, hexToBytes, toHex, type Address } from "viem";
import { pub, wallet, victim, attacker, deployer, tokenAbi, loadDeployments, recordTx, revertReason, fmt, c, step, txLine } from "./lib.ts";
import { loadVictimPqKey } from "./pqkey.ts";

const abi = [...tokenAbi, ...parseAbi([
  "function pqPermitMessage(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline) view returns (bytes)",
  "function permitPQ(address owner,address spender,uint256 value,uint256 deadline,bytes pqSignature)",
  "error InvalidPQSignature(address owner)", "error PQKeyNotRegistered(address owner)", "error PQPrecompileUnavailable()",
])];
const d = loadDeployments();
const token = d.contracts.PQPermitToken as Address;
const V = victim(), relayer = deployer(), A = attacker();
const value = parseEther("100");
const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
console.log(c.bold(`PQPermitToken ${token}`));

step("V signs the permit digest with ML-DSA-87, offline. V sends NO transaction");
const sk = await loadVictimPqKey(V.address);
const nonce = await pub.readContract({ address: token, abi, functionName: "nonces", args: [V.address] });
const digest = await pub.readContract({ address: token, abi, functionName: "permitDigest", args: [V.address, relayer.address, value, nonce, deadline] });
// domain-separated: "qoregap-permit-v1|" || digest (never sign the bare digest with the account's ML-DSA key)
const message = await pub.readContract({ address: token, abi, functionName: "pqPermitMessage", args: [V.address, relayer.address, value, nonce, deadline] });
const expected = toHex(new Uint8Array([...new TextEncoder().encode("qoregap-permit-v1|"), ...hexToBytes(digest)]));
if (message.toLowerCase() !== expected.toLowerCase()) throw new Error("pqPermitMessage mismatch (old contract deployed?)");
const sig = mldsa87.sign(sk, hexToBytes(message));
console.log(c.dim(`  digest ${digest}\n  signed message = "qoregap-permit-v1|" || digest (${hexToBytes(message).length} bytes)\n  ML-DSA-87 signature: ${sig.length} bytes`));

step("Q-Day attacker tries permitPQ with a forged signature (has V's classical key, not its ML-DSA key)");
const forged = mldsa87.sign(mldsa87.keygen().secretKey, hexToBytes(message));
try {
  await pub.simulateContract({ account: A, address: token, abi, functionName: "permitPQ", args: [V.address, A.address, value, deadline, toHex(forged)] });
  console.log(c.red("  simulation succeeded?!"));
} catch (e) { console.log(`  revert: ${c.green(revertReason(e))}`); }

step("relayer submits V's real permitPQ, verified on-chain by the PQC precompile");
const h = await wallet(relayer).writeContract({ address: token, abi, functionName: "permitPQ", args: [V.address, relayer.address, value, deadline, toHex(sig)] });
const rc = await pub.waitForTransactionReceipt({ hash: h });
txLine(`permitPQ (status=${rc.status}, gas=${rc.gasUsed})`, h);
recordTx("pqPermit", h);
const a = await pub.readContract({ address: token, abi, functionName: "allowance", args: [V.address, relayer.address] });
console.log(`\n  allowance(V, relayer) = ${c.green(fmt(a))}  ${c.green("gasless AND post-quantum")}`);
