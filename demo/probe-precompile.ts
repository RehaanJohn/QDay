import { mldsa87 } from "@qorechain/pqc";
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, toHex, keccak256, toBytes } from "viem";
const pub = createPublicClient({ transport: http("https://evm-testnet.qore.host") });
const abi = parseAbi(["function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool valid)"]);
const { publicKey, secretKey } = mldsa87.keygen();
const msg = toBytes(keccak256(toBytes("qoregap")));
const sig = mldsa87.sign(secretKey, msg);
console.log("pk", publicKey.length, "sig", sig.length, "local verify", mldsa87.verify(publicKey, msg, sig));
for (const [label, s] of [["good", sig], ["bad", sig.map((b, i) => (i === 0 ? b ^ 1 : b))]] as const) {
  const data = encodeFunctionData({ abi, functionName: "pqcVerify", args: [toHex(publicKey), toHex(s), toHex(msg)] });
  const r = await pub.call({ to: "0x0000000000000000000000000000000000000a01", data });
  const gas = await pub.estimateGas({ to: "0x0000000000000000000000000000000000000a01", data }).catch((e) => String(e).slice(0, 80));
  console.log(label, "raw", r.data?.slice(0, 70), r.data && r.data !== "0x" ? decodeFunctionResult({ abi, functionName: "pqcVerify", data: r.data }) : "(empty)", "gas", gas);
}
