# Submission kit (for the project page + video)

**Name:** QoreGap: gasless approvals for post-quantum EVM accounts
**Category:** Post-Quantum dApp (also eligible: Q-Day Survivor award, Best AI-Native Build via `AI_USAGE.md`)

## Description (paste)
QoreChain's EVM requires a PQ-signed authorisation window. Since v3.2.8, the chain also checks the signer's window when a contract uses `ecrecover`. Our testnet runs verified that a closed or exhausted window blocks a classical permit. QoreGap restores gasless approvals for the token owner. `PQSignedPermit` lets the owner sign an ERC-2612 permit offline with ML-DSA-87 over a domain-separated message ("qoregap-permit-v1|" + digest). A relayer with its own scoped window submits the permit and pays gas. The token checks the signature against the owner's registered key through QoreChain's PQC precompiles (0x0a02 key status, 0x0a01 verify). The owner opens no window and sends no transaction. The demo verifies that the scoped relayer window refuses transfers outside its allowlist and contract creation. QoreGap runs on diana testnet and includes a consent-gated fallback, a signature-path scanner, and an SDK-only testnet harness.

## How it's made (paste)
Solidity 0.8.24 + OpenZeppelin v5 (ERC20Permit, EIP712, Nonces), Foundry (27 tests, mocked precompiles, fuzz). On-chain ML-DSA-87 verification uses QoreChain's PQC Verify (0x…0a01) and Key Status (0x…0a02) precompiles. Signatures are produced with @qorechain/pqc, and we checked byte-compatibility against the live precompile. The testnet harness uses @qorechain/sdk for unified eth-native accounts, PQ key registration with proof of possession, and hybrid-signed window management. Demo windows use allowedTargets. Initial contract deployment uses a short unscoped window so it can create contracts. The EVM client is viem, and the scanner uses TypeScript, regex, and brace matching. Testnet evidence is in deployments/testnet.json. The two-stage QCAI audit scored 75/100 on Stage 1 and 85/100 on Stage 2 (Medium risk, four repeated findings). Both reports, finding responses, and the changes made since deployment are in docs/AUDIT.md.

Cover for upload (1600 × 900 PNG) · [qoregap-cover.png](qoregap-cover.png)

Recorded walkthrough (2:10 MP4) · [qoregap-demo.mp4](qoregap-demo.mp4). It shows the recorded Diana permit, the 27-test result for the hardened source, and both QCAI scores.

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
- **1:00-1:50 The fix.** Show `PQSignedPermit.sol` (`permitPQ`, `pqPermitMessage` with the `qoregap-permit-v1|` prefix). Run `npm run demo:pq`: ML-DSA signature (4627 bytes) made offline over the 50-byte domain-separated message, forged signature rejected, relayer's permitPQ succeeds with 271k gas, and V sent nothing. Open the tx in the explorer. Then `npm run demo:scoped`: the relayer's window is scoped, so an out-of-scope transfer and a contract creation are refused.
- **1:50-2:15 Tooling.** `npm run scan -- contracts/src scanner/fixtures`: flags vault, Permit2-like and ERC-1271 fixtures, marks PQ tokens mitigated. Mention the SDK-only harness (`npm run setup -- register`).
- **2:15-2:45 Audit + limits.** Show both QCAI reports and the finding responses in `docs/AUDIT.md`. Stage 2 scored 85/100 with four repeated findings. The relayer needs its own PQ key and window. The precompiles are testnet-only and need governance for mainnet. The scanner is heuristic. One line to adopt: `is ERC20, PQSignedPermit`.

For a recording without test keys, show `npm run demo:check` querying both registered keys and the current allowance. Open the recorded `pqPermit` receipt in the testnet explorer and use the README tables for the earlier window checks. The live allowance may differ from the 100 tokens in the recorded demo.

## Don't claim
- That QoreChain is vulnerable. Its gate held in every test we ran.
- That the ecrecover gap is novel (EIP-8151 discusses it).
- That PQSignedPermit works on mainnet today.
- That the scanner is sound or complete.
- That nobody pays: the relayer pays gas and needs its own window. The owner pays nothing.
- That a wallet can produce the PQ permit today. The demo signs with @qorechain/pqc.
