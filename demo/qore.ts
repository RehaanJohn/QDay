/**
 * QoreChain native-lane helpers (via @qorechain/sdk): unified accounts, PQC key registration,
 * EVM authorisation windows. Replaces the qorechaind CLI steps of the runbook.
 *
 * Each actor = one secp256k1 seed (VICTIM_PK / ATTACKER_PK, also its EVM key) plus an
 * INDEPENDENT 32-byte PQC secret (VICTIM_PQC_SECRET / ATTACKER_PQC_SECRET) from which the
 * ML-DSA-87 key is derived. That independence is the whole point: in the demo the attacker
 * holds V's classical key, not V's PQC secret.
 */
import "dotenv/config";
import {
  unifiedAccountFromSeed, EthNativeSigner, buildRegisterPqcKeyMsg, signProofOfPossession,
  openEvmWindowMsg, closeEvmWindowMsg, fetchEvmWindow,
  type EthBroadcaster, type EthTxParams, type UnifiedAccount,
} from "@qorechain/sdk";
import { hexToBytes } from "viem";

export const REST = process.env.QORE_REST ?? "https://api-testnet.qore.host";
export const COSMOS_CHAIN_ID = process.env.QORE_CHAIN_ID ?? "qorechain-diana";
const FEE = (gas: number, uqor: number) => ({ amount: [{ denom: "uqor", amount: String(uqor) }], gas: String(gas) });

export function actor(name: "VICTIM" | "ATTACKER"): UnifiedAccount {
  const seed = process.env[`${name}_PK`], pqc = process.env[`${name}_PQC_SECRET`];
  if (!seed || !pqc) throw new Error(`missing ${name}_PK / ${name}_PQC_SECRET in .env (run: npx tsx demo/setup.ts init)`);
  return unifiedAccountFromSeed(hexToBytes(seed as `0x${string}`), { pqcSecret: hexToBytes(pqc as `0x${string}`) });
}

type AccountFields = { account_number?: string; sequence?: string };

type TxEnvelope = {
  tx_response?: {
    code: number;
    txhash: string;
    height: string;
    gas_used: string;
    gas_wanted: string;
    raw_log: string;
  };
};

async function get<T>(path: string) {
  const r = await fetch(REST + path);
  return { status: r.status, body: (await r.json()) as T };
}

export async function balanceUqor(addr: string): Promise<bigint> {
  const { body } = await get<{ balance?: { amount?: string } }>(`/cosmos/bank/v1beta1/balances/${addr}/by_denom?denom=uqor`);
  return BigInt(body?.balance?.amount ?? 0);
}

export async function accountSeq(addr: string) {
  const { status, body } = await get<{ account: AccountFields & { base_account?: AccountFields } }>(`/cosmos/auth/v1beta1/accounts/${addr}`);
  if (status !== 200) throw new Error(`account ${addr} not found on chain (fund it first): ${JSON.stringify(body).slice(0, 160)}`);
  const a = body.account?.base_account ?? body.account;
  return { accountNumber: BigInt(a.account_number ?? 0), sequence: BigInt(a.sequence ?? 0) };
}

export async function pqcStatus(addr: string) {
  const { status, body } = await get<{ found?: boolean }>(`/qorechain/pqc/v1/account/${addr}`);
  return { status, registered: status === 200 && body?.found === true, body };
}

/** Minimal Cosmos REST broadcaster for EthNativeSigner. */
const transport: EthBroadcaster = {
  async broadcastTx(tx: Uint8Array, timeoutMs = 60_000, pollMs = 1_500) {
    const r = await fetch(`${REST}/cosmos/tx/v1beta1/txs`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tx_bytes: Buffer.from(tx).toString("base64"), mode: "BROADCAST_MODE_SYNC" }),
    });
    const j = (await r.json()) as TxEnvelope;
    const tr = j.tx_response;
    if (!tr) throw new Error(`broadcast failed: ${JSON.stringify(j).slice(0, 300)}`);
    if (tr.code !== 0) return { code: tr.code, transactionHash: tr.txhash, rawLog: tr.raw_log };
    for (const end = Date.now() + timeoutMs; Date.now() < end; ) {
      await new Promise((s) => setTimeout(s, pollMs));
      const { status, body } = await get<TxEnvelope>(`/cosmos/tx/v1beta1/txs/${tr.txhash}`);
      if (status === 200 && body.tx_response) {
        const t = body.tx_response;
        return { code: t.code, transactionHash: t.txhash, height: Number(t.height), gasUsed: BigInt(t.gas_used), gasWanted: BigInt(t.gas_wanted), rawLog: t.raw_log };
      }
    }
    throw new Error(`tx ${tr.txhash} not included within ${timeoutMs}ms`);
  },
};

async function send(acct: UnifiedAccount, mode: "classical" | "hybrid", messages: EthTxParams["messages"], fee = FEE(600_000, 90_000)) {
  const signer = new EthNativeSigner(acct, { signMode: mode, rest: REST });
  const seq = await accountSeq(acct.cosmos);
  const res = await signer.signAndBroadcast(transport, { chainId: COSMOS_CHAIN_ID, ...seq, messages, fee });
  if (res.code !== 0) throw new Error(`tx ${res.transactionHash} failed code=${res.code}: ${res.rawLog}`);
  return res.transactionHash;
}

/** Register the account's ML-DSA-87 key (the one classical-signed bootstrap tx; must be its first tx). */
export async function registerPqcKey(acct: UnifiedAccount) {
  const proofOfPossession = signProofOfPossession({ chainId: COSMOS_CHAIN_ID, account: acct.cosmos, algorithmId: 1, keypair: acct.pqc });
  const msg = buildRegisterPqcKeyMsg(acct.cosmos, {
    pqcKeypair: acct.pqc, ecdsaPubkey: hexToBytes(acct.publicKey as `0x${string}`), proofOfPossession,
  });
  return send(acct, "classical", [msg]);
}

/**
 * Open an EVM authorisation window (hybrid-signed: needs the ML-DSA key). maxValue in uqor incl. fees.
 * allowedTargets (chain v3.2.3+): when non-empty the window only admits txs TO these contracts and
 * refuses contract creation. Every window in the demo is scoped except the short deploy window.
 */
export async function openWindow(acct: UnifiedAccount, blocks: number, maxTxs: number, maxValueUqor: string, allowedTargets: string[] = []) {
  return send(acct, "hybrid", [openEvmWindowMsg({ sender: acct.cosmos, blocks, maxTxs, maxValue: maxValueUqor, allowedTargets })], FEE(400_000, 80_000));
}

export async function closeWindow(acct: UnifiedAccount) {
  return send(acct, "hybrid", [closeEvmWindowMsg(acct.cosmos)], FEE(400_000, 40_000));
}

export const windowStatus = (acct: UnifiedAccount) => fetchEvmWindow({ rest: REST, address: acct.cosmos });
