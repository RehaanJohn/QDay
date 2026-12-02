import "dotenv/config";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  createPublicClient, createWalletClient, http, defineChain, parseAbi, type Hex, type Address,
  BaseError, ContractFunctionRevertedError, decodeErrorResult,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const ROOT = resolve(import.meta.dirname, "..");
export const DEPLOY_FILE = resolve(ROOT, "deployments/testnet.json");

export const RPC = process.env.RPC_URL ?? "https://evm-testnet.qore.host";
export const CHAIN_ID = Number(process.env.CHAIN_ID ?? 9800);
export const EXPLORER = process.env.EXPLORER_TX ?? "https://explore.qore.network/tx/";

export const chain = defineChain({
  id: CHAIN_ID,
  name: "QoreChain Testnet (diana)",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});

function key(name: string): Hex {
  const v = process.env[name];
  if (!v) throw new Error(`missing ${name} in .env (see .env.example)`);
  return (v.startsWith("0x") ? v : `0x${v}`) as Hex;
}
export const victim = () => privateKeyToAccount(key("VICTIM_PK"));
export const attacker = () => privateKeyToAccount(key("ATTACKER_PK"));
export const deployer = () => privateKeyToAccount(key(process.env.DEPLOYER_PK ? "DEPLOYER_PK" : "ATTACKER_PK"));

export const pub = createPublicClient({ chain, transport: http(RPC) });
export const wallet = (account: ReturnType<typeof victim>) => createWalletClient({ account, chain, transport: http(RPC) });

export const tokenAbi = parseAbi([
  "function name() view returns (string)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function nonces(address) view returns (uint256)",
  "function transfer(address,uint256) returns (bool)",
  "function transferFrom(address,address,uint256) returns (bool)",
  "function permit(address owner,address spender,uint256 value,uint256 deadline,uint8 v,bytes32 r,bytes32 s)",
  "function permitDigest(address,address,uint256,uint256,uint256) view returns (bytes32)",
  "function registerConsent(bytes32)",
  "function hasConsent(address,bytes32) view returns (bool)",
  "error NoPQConsent(address signer, bytes32 digest)",
  "error ERC2612InvalidSigner(address signer, address owner)",
  "error ERC2612ExpiredSignature(uint256 deadline)",
  "error ECDSAInvalidSignature()",
]);

export const pqcStatusAbi = parseAbi([
  "function pqcKeyStatus(address account) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)",
]);
export const PQC_KEY_STATUS = "0x0000000000000000000000000000000000000a02" as Address;

export type Deployments = {
  rpc: string; chainId: number;
  accounts: Record<string, string>;
  contracts: Record<string, string>;
  txs: Record<string, string>;
};
export function loadDeployments(): Deployments {
  if (!existsSync(DEPLOY_FILE)) return { rpc: RPC, chainId: CHAIN_ID, accounts: {}, contracts: {}, txs: {} };
  return JSON.parse(readFileSync(DEPLOY_FILE, "utf8"));
}
export function saveDeployments(d: Deployments) {
  writeFileSync(DEPLOY_FILE, JSON.stringify(d, null, 2) + "\n");
}
export function recordTx(name: string, hash: string) {
  const d = loadDeployments(); d.txs[name] = hash; saveDeployments(d);
}

/** Sign an ERC-2612 permit AS the victim using only the classical secp256k1 key. Pure offline. */
export async function signPermit(token: Address, spender: Address, value: bigint, deadline: bigint) {
  const v = victim();
  const [name, nonce] = await Promise.all([
    pub.readContract({ address: token, abi: tokenAbi, functionName: "name" }),
    pub.readContract({ address: token, abi: tokenAbi, functionName: "nonces", args: [v.address] }),
  ]);
  const sig = await v.signTypedData({
    domain: { name, version: "1", chainId: CHAIN_ID, verifyingContract: token },
    types: { Permit: [
      { name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" },
      { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
    ] },
    primaryType: "Permit",
    message: { owner: v.address, spender, value, nonce, deadline },
  });
  const r = `0x${sig.slice(2, 66)}` as Hex;
  const s = `0x${sig.slice(66, 130)}` as Hex;
  const vByte = parseInt(sig.slice(130, 132), 16);
  return { owner: v.address, nonce, r, s, v: vByte };
}

export function revertReason(e: unknown): string {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (r?.data) return `${r.data.errorName}(${(r.data.args ?? []).join(", ")})`;
    const raw = (e.walk() as { data?: Hex })?.data;
    if (raw) try { const d = decodeErrorResult({ abi: tokenAbi, data: raw }); return `${d.errorName}(${(d.args ?? []).join(", ")})`; } catch {}
    return e.shortMessage;
  }
  return String(e);
}

export const fmt = (x: bigint) => (Number(x) / 1e18).toLocaleString();
export const c = {
  red: (s: string) => `\x1b[1;31m${s}\x1b[0m`, green: (s: string) => `\x1b[1;32m${s}\x1b[0m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`, bold: (s: string) => `\x1b[1m${s}\x1b[0m`, cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
};
export const step = (s: string) => console.log(`\n${c.bold("▶ " + s)}`);
export const txLine = (label: string, hash: string) => console.log(`  ${label}: ${c.cyan(hash)}\n  ${c.dim(EXPLORER + hash)}`);
