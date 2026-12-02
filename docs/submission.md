# Submission kit (for the project page + video)

**Name:** QoreGap: gasless approvals for post-quantum EVM accounts
**Category:** Post-Quantum dApp (also eligible: Q-Day Survivor award, Best AI-Native Build via `AI_USAGE.md`)

## Description (paste)
QoreChain's EVM only accepts transactions from accounts with a PQ-signed authorisation window. Since v3.2.8 it also gates in-contract `ecrecover` on that window, which closes the Q-Day hole in permit/Permit2/EIP-712. We verified the gate on testnet with real transactions: a permit drain using a stolen classical key is blocked when the victim's window is closed or used up. The price is that a classical permit now only counts if the owner first sends a PQ-signed transaction to open a window. QoreGap brings owner-free approvals back, post-quantum native. `PQSignedPermit` lets the owner sign the ERC-2612 permit with ML-DSA-87, offline, over a domain-separated message ("qoregap-permit-v1|" + digest). A relayer submits it, and the contract verifies it on-chain against the owner's registered key through QoreChain's PQC precompiles (0x0a02 key status, 0x0a01 verify). No ecrecover, and the owner sends no transaction, opens no window and pays nothing. Every window in the demo is scoped with allowedTargets to our contracts, and we show out-of-scope transfers and contract creation being refused. Live on testnet, plus a portable consent-gated fallback for ungated chains, a signature-path scanner, an SDK-only testnet harness, and a two-stage QCAI audit.

## How it's made (paste)
Solidity 0.8.24 + OpenZeppelin v5 (ERC20Permit, EIP712, Nonces), Foundry (22 tests, mocked precompiles, fuzz). On-chain ML-DSA-87 verification uses QoreChain's PQC Verify (0x…0a01) and Key Status (0x…0a02) precompiles. Signatures are produced with @qorechain/pqc, and we checked byte-compatibility against the live precompile. The testnet harness uses @qorechain/sdk end to end: unified eth-native accounts with an independent PQC secret, MsgRegisterPQCKeyV2 with proof of possession (classical bootstrap via EthNativeSigner), and MsgOpenEVMWindow/MsgCloseEVMWindow hybrid-signed and scoped with allowedTargets. That's how we measured QoreChain's ecrecover gate across closed, exhausted and live windows. EVM side: viem. Scanner: TypeScript, regex plus brace matching. All addresses and tx hashes are in deployments/testnet.json.

## Kits actually used (tick only these)
- QoreChain SDK (`@qorechain/sdk`): demo/qore.ts, demo/setup.ts
- qorechain-pqc (`@qorechain/pqc`): demo/05-pq-permit.ts, demo/pqkey.ts, demo/probe-precompile.ts

## Testnet addresses for the form
- qor13q76jes3598y6vwpxv455crms5zkr2w6dyxj3t (victim, 0x883dA96611a14E4d31c1332B4a607b850561a9DA)
- qor1tmg3w8nkefcn0x0zatekdzt8qfjx0rpgrlrlmh (attacker/deployer, 0x5ed1171E76Ca713799e2EAf36689670264678C28)
- PQPermitToken 0xeec06149d831ade0b978dd0c7d4ae4dd0cb2d043 (permitPQ tx 0x988c41f23124463948dcb7b74ed28c7adba492078db1999b6e1f0b148c8a560d)

## Video script (2:45, limit 3:00)
- **0:00-0:20 Problem.** "QoreChain makes PQ keys mandatory for EVM txs. Permits and EIP-712 signatures are checked *inside* contracts, so the signer never sends a tx. Did that leave a Q-Day hole?"
- **0:20-1:00 We tested it.** Show `npm run demo:check` (both accounts REGISTERED, 2592-byte ML-DSA keys). Then `npm run demo:attack`: direct tx as V refused, and the permit drain blocked with `ECDSAInvalidSignature`. Then show the README table B: closed, exhausted and live. "QoreChain's v3.2.8 gate holds. But now a classical permit needs the owner to send a PQ-signed window transaction first."
- **1:00-1:50 The fix.** Show `PQSignedPermit.sol` (`permitPQ`, `pqPermitMessage` with the `qoregap-permit-v1|` prefix). Run `npm run demo:pq`: ML-DSA signature (4627 bytes) made offline over the 50-byte domain-separated message, forged signature rejected, relayer's permitPQ succeeds with 271k gas, and V sent nothing. Open the tx in the explorer. Then `npx tsx demo/08-scoped-window.ts`: the relayer's window is scoped, so an out-of-scope transfer and a contract creation are refused.
- **1:50-2:15 Tooling.** `npm run scan -- contracts/src scanner/fixtures`: flags vault, Permit2-like and ERC-1271 fixtures, marks PQ tokens mitigated. Mention the SDK-only harness (`npm run setup -- register`).
- **2:15-2:45 Audit + limits.** Flash `docs/AUDIT.md` (QCAI stage 1 → fixes → stage 2). The relayer needs its own PQ key and window. The precompiles are testnet-only today and need governance for mainnet. The scanner is heuristic. One line to adopt: `is ERC20, PQSignedPermit`.

## Don't claim
- That QoreChain is vulnerable. Its gate held in every test we ran.
- That the ecrecover gap is novel (EIP-8151 discusses it).
- That PQSignedPermit works on mainnet today.
- That the scanner is sound or complete.
- That nobody pays: the relayer pays gas and needs its own window. The owner pays nothing.
- That a wallet can produce the PQ permit today. The demo signs with @qorechain/pqc.
