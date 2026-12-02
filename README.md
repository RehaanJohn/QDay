# QoreGap: gasless approvals for post-quantum EVM accounts

> **Build Before Q-Day** · **Post-Quantum dApp** · live on QoreChain testnet (`qorechain-diana`, EVM chainId 9800)
>
> Scoped EVM windows · `pqcVerify` + `pqcKeyStatus` precompiles from Solidity · [Two-stage QCAI audit](docs/AUDIT.md) · 27 Foundry tests

**The problem.** On QoreChain, an EVM transaction is only accepted from an account that has an ML-DSA-87 key and a PQ-signed **EVM authorisation window**. Contracts that verify a classical signature *inside* the EVM (ERC-2612 `permit`, Permit2, EIP-712 orders, meta-transactions) used to bypass that check, because the signer never sends a transaction. A Q-Day attacker holding only the classical key could drain the account. QoreChain **v3.2.8** closed this: in-contract `ecrecover` now only succeeds while the signer's own window is live.

**We verified that gate on testnet**, with real transactions. The permit drain is blocked when the victim's window is closed and when it is used up. A classical permit on QoreChain must be relayed during a live window opened by a PQ-signed owner transaction. The resulting allowance persists once the window closes.

**QoreGap brings gasless approvals back, post-quantum native:**

1. **`PQSignedPermit`**: the owner signs the ERC-2612 permit digest with **ML-DSA-87** (domain-separated: `"qoregap-permit-v1|" || digest`), offline. A relayer submits `permitPQ(...)`. The contract fetches the owner's *registered* key from QoreChain's PQC module and verifies the signature on-chain through the chain's PQC precompiles. There's no `ecrecover`, and the owner sends no transaction, opens no window and pays nothing. (The relayer is a normal PQ account with its own scoped window.) One line to adopt: `contract MyToken is ERC20, PQSignedPermit`.
2. **`PQConsent` / `PQGatedPermit`**: a portable consent layer. A classical signature only counts after the owner registers that exact digest in a normal transaction. The security of that step depends on how the chain authorizes transactions from the owner's account.
3. **`qoregap-scan`**: identifies candidate signature-authorization paths in Solidity and flags paths with recognizable QoreGap mitigations for review.
4. **SDK-only testnet harness**: unified accounts, ML-DSA registration with proof of possession, and EVM window open/close, all from TypeScript with `@qorechain/sdk`. No CLI needed.

## On-chain evidence (testnet)

Victim **V** `0x883dA96611a14E4d31c1332B4a607b850561a9DA` / `qor13q76jes3598y6vwpxv455crms5zkr2w6dyxj3t`: ML-DSA-87 registered, holds the tokens.
Attacker **A** `0x5ed1171E76Ca713799e2EAf36689670264678C28` / `qor1tmg3w8nkefcn0x0zatekdzt8qfjx0rpgrlrlmh`: own PQ account, **also holds V's classical key** (simulated Q-Day).
Everything is in [`deployments/testnet.json`](deployments/testnet.json). Explorer: https://explore.qore.network (Testnet toggle).

**Contracts:** PQPermitToken `0xeec06149d831ade0b978dd0c7d4ae4dd0cb2d043` · GatedToken `0xc9c955d54ded7c1509a5309d8bc5e1862ee65cac` · VulnerableToken (plain OZ) `0x9a57b50236e9c4306f8921e81d66782cc77906cf`, `0x17613338d5aea829167307493eb5c2aeef00eb66`

### A. The gasless PQ permit works

The recorded permit uses the Diana deployment from before the Stage 1 audit hardening. See [the audit record](docs/AUDIT.md) for the current source and verification.

| What | Result | Tx |
|---|---|---|
| V signs a permit with ML-DSA-87 offline. Relayer calls `permitPQ` through its **scoped** window. **V sends nothing, V's window closed** | ok: allowance 100, 270,775 gas | `0x988c41f23124463948dcb7b74ed28c7adba492078db1999b6e1f0b148c8a560d` |
| A calls `permitPQ` with a forged ML-DSA signature | reverted `InvalidPQSignature` | eth_call (`npm run demo:pq`) |
| A uses classical `permit` on PQ-protected tokens | reverted `NoPQConsent` | `0xe3e8c3b6e83dd7c9b10e2203728b87a156e4d921c3913e64042446d1d12fe834` |
| A signature over the bare digest (no domain prefix) | rejected `InvalidPQSignature` | Foundry `test_rawDigestSignatureRejected` |

### B. QoreChain's `ecrecover` window gate, measured

| Victim's window | A sends a tx **as V** (classical key) | A relays a classical **permit** signed with V's key |
|---|---|---|
| **closed** | refused `no open EVM authorisation window` | **blocked** `ECDSAInvalidSignature`: `0x662471a860662028ee57b5b50344a524e0f23d991157b3bf5901bc680a053a38` |
| **exhausted** (scoped 1-tx window `9BC9C7E0…3D1E`, tx used `0x436a54b8…baf4`, 597 blocks left) | refused `EVM authorisation window exhausted` | **blocked** `ECDSAInvalidSignature` (eth_call) |
| **live** (opened `F1E6094C…58839`, before we scoped windows) | accepted (by design: the window authorises V's account) | **succeeds**: V drained, permit `0x2228745b…7585`, transferFrom `0xe2d808d2…c97c` |

Takeaway: the gate is sound. Your classical key only counts inside a window you opened with your PQ key. But it also means a classical `permit` is never free for the owner on QoreChain. Even our consent-gated token holds during a live window (`NoPQConsent`, `0xf762f9465af9cb9d7bdc0ed15d87369cf9b9ae19e9b0a4c4a0a303e4ec2a90e0`), and its consent flow works (`registerConsent` `0xf26cebf5…06ec`, permit `0x99b08355…9c6a`).

### C. Every window is scoped

All demo windows are opened with the SDK's `allowedTargets` (chain v3.2.3+), listing only our four contracts. The one exception is a 3-tx deploy window, closed right after the deploy, because scoped windows refuse contract creation. `npm run demo:scoped`:

| Relayer's scoped window (`8D7EE4D6…6C88`) | Result |
|---|---|
| `permitPQ` to PQPermitToken (listed) | admitted (table A) |
| plain QOR transfer to V (not listed) | **refused** `the window does not list 0x883d… as an allowed target` |
| contract creation | **refused** `the window admits listed recipients only, not contract creation` |

| Window | Opened / closed |
|---|---|
| deploy (unscoped, 3 txs, ~5 min) | `065B5980…C3B` / `70C91701…AF79` |
| relayer (scoped, 30 txs, 1h, 20 QOR) | `8D7EE4D6…6C88` |
| victim (scoped, 2 txs, 10 min) | `19E4B290…DA27` / `02EB6F0F…7675` |
| victim, exhaust test (scoped to VulnerableToken, 1 tx) | `9BC9C7E0…3D1E` / `F4CEAEB9…CE8B` |

## How `PQSignedPermit` works

```solidity
contract MyToken is ERC20, PQSignedPermit {
    constructor() ERC20("My", "MY") ERC20Permit("My") {}
}
```

```ts
// owner, offline: no tx, no window
const msg = await token.read.pqPermitMessage([owner, spender, value, nonce, deadline]); // "qoregap-permit-v1|" || EIP-712 digest (50 B)
const sig = mldsa87.sign(pqSecretKey, hexToBytes(msg));                                  // @qorechain/pqc, 4627 bytes
// anyone:
await token.write.permitPQ([owner, spender, value, deadline, toHex(sig)]);
```

| Step | Precompile |
|---|---|
| Fetch the owner's registered ML-DSA pubkey (requires `registered && possessionProven`) | `0x…0a02` `pqcKeyStatus(address)` |
| Verify the signature over `"qoregap-permit-v1|" || digest` | `0x…0a01` `pqcVerify(pubkey, sig, msg)` |

- **Same digest as ERC-2612:** same nonce space and domain, and replay-protected by OZ `_useNonce`.
- **Domain-separated:** the account's ML-DSA key also signs its chain transactions, and QoreChain says never to sign raw bytes with it outside reserved domains. So the signed message is the ASCII prefix `qoregap-permit-v1|` followed by the digest, never the bare 32 bytes. A bare-digest signature is rejected.
- **The key comes from the chain, never from the caller,** so a relayer can't substitute a key.
- **Fails closed:** an inactive precompile returns success with empty data (mainnet today), so return lengths are checked and the call reverts `PQPrecompileUnavailable`.
- **Cost:** about 270k gas for the relayer (2.6KB pubkey and 4.6KB signature).
- **Classical `permit` stays consent-gated** through `PQGatedPermit`. Its protection assumes the owner retains control of transactions from their account.
- **Caveat:** the PQC precompiles are **active on testnet only** (governance proposal 21). Mainnet needs the same proposal.

## Quickstart

Requirements: Node ≥ 20, [Foundry](https://getfoundry.sh).

```bash
npm ci
cd contracts && forge install foundry-rs/forge-std --no-git && cd ..
npm run typecheck
npm run test:contracts                       # 27 Foundry tests
npm run scan -- contracts/src scanner/fixtures # expected exit 1 for the demo baseline and fixtures
npm run probe:pqc                            # checks @qorechain/pqc signatures against the live testnet precompile
npm run demo:check                           # read-only, no keys: PQ key status via 0x…0a02, balances, the permitPQ allowance
```

### Local dApp UI

```bash
npm run dev        # http://localhost:5173 (auto-restarts on changes)
```

The page opens with a 3D lattice hero (Three.js): a quantum pulse shatters the secp256k1 ring while the ML-DSA lattice holds. Then comes a 10-slide pitch deck with wire diagrams (arrow keys, or **Present** for fullscreen), followed by the live demo. The demo shows the owner's and relayer's ML-DSA key status (read via precompile `0x…0a02`), their EVM windows and the live allowance. **"Sign with ML-DSA-87 & relay"** runs the full gasless flow on testnet (for example `0xf0de24875fdfdc9c0077725561dc36276edb4e67737d7b3129daf465a00134ad`). Three attacker buttons simulate the Q-Day attacks against testnet: a classical permit on a plain token (`ECDSAInvalidSignature`, QoreChain's gate), a classical permit on PQPermitToken (`NoPQConsent`) and a forged ML-DSA `permitPQ` (`InvalidPQSignature`). The server binds to 127.0.0.1 and uses the test keys in `.env`. Without them the page is read-only.

### Reproduce the testnet demo

No CLI is needed. Accounts, ML-DSA registration and windows all go through `@qorechain/sdk` ([docs/runbook.md](docs/runbook.md)).

```bash
npm run setup -- init                  # fresh TEST identities -> .env (secp256k1 seed + independent PQC secret per actor)
npm run setup -- status                # fund both qor1 addresses at https://dashboard.qorechain.io/faucet
npm run setup -- register              # ML-DSA-87 + proof of possession (each account's first tx)
npm run setup -- window-deploy         # short unscoped window (scoped windows refuse CREATE)
npm run build:contracts && npm run deploy
npm run setup -- close-attacker        # close it right away
npm run setup -- window-attacker       # SCOPED relayer window: allowedTargets = our contracts
npm run demo:check                     # PQ key status read via precompile 0x…0a02
npm run demo:pq                        # A: gasless ML-DSA permit
npm run demo:scoped       # C: out-of-scope transfer and CREATE refused
npm run demo:attack                    # B: window closed, drain blocked by QoreChain
npm run demo:exhausted    # B: window used up, drain still blocked
npm run demo:gated                     # PQ-protected token refuses classical permit
```

`demo:race` / `demo:legit` (with `setup -- window-victim` / `close-victim` around them) reproduce the live-window row and the consent flow.

## Scanner

```
npx tsx scanner/qoregap-scan.ts <paths...> [--json] [--no-color]
```

Flags patterns associated with in-contract signature verification. A live signer window applies to QoreChain's `ecrecover` path. Other findings need manual review. Recognized `PQConsent`, `PQSignedPermit`, and `pqcVerify` patterns are marked mitigated by the heuristic.

| Pattern | Severity |
|---|---|
| `ecrecover(` · `ECDSA.recover` / `tryRecover` | Critical |
| `ERC20Permit` / `permit(` · `isValidSignature` / `SignatureChecker` | High |
| `EIP712` / `_hashTypedDataV4` | Medium |

Exits 1 on unmitigated Critical/High findings, so it works as a CI gate. **It is a heuristic** (regex plus brace matching): it finds candidates, and a human must triage them. It is not sound or complete.

## Layout

```
contracts/src/    PQSignedPermit.sol, PQGatedPermit.sol, PQConsent.sol, PQPermitToken.sol, GatedToken.sol, VulnerableToken.sol
contracts/test/   27 Foundry tests (PQ permit with mocked precompiles, consent, attack, fuzz)
scanner/          qoregap-scan.ts + fixtures (raw ecrecover vault, Permit2-like, ERC-1271, safe)
ui/               local dApp page + server (npm run dev)
demo/             setup.ts + qore.ts (SDK: accounts, PQC registration, scoped windows), 00-08 scenario scripts
deployments/      testnet.json: every address and tx hash
docs/             threat-model.md, runbook.md, submission.md, AUDIT.md + audit/ (QCAI reports)
AI_USAGE.md       how AI was used to build this
```

## Limits and notes

- The relayer pays gas (about 271k) and needs its own PQ key and window. Each `permitPQ` uses one of its window's txs. The owner pays nothing.
- No wallet produces the `qoregap-permit-v1|` message yet. The demo signs with `@qorechain/pqc`.
- `PQSignedPermit` needs the PQC precompiles. They're active on testnet only. On mainnet it fails closed until governance enables them.
- Only contracts that adopt it benefit. Immutable contracts (DAI, Permit2) can't. Their users need a window per approval.
- On QoreChain, `PQGatedPermit`'s classical `permit` must land while the owner's window is live, because the protocol gate applies on top.
- We didn't test the gate on mainnet with a PQ-registered account. In one `eth_call` probe from a non-registered key, mainnet `ecrecover` recovered normally.
- Node quirk: under `eth_call` state overrides, the testnet node reports the PQC precompiles as inactive from contract context. Plain calls work.
- The scanner is heuristic.

## Credits

OpenZeppelin Contracts v5 (ERC20, ERC20Permit, EIP712, Nonces) · Foundry / forge-std · viem · QoreChain kits: **`@qorechain/sdk`** (unified eth-native accounts, `buildRegisterPqcKeyMsg`, `signProofOfPossession`, `openEvmWindowMsg`, `EthNativeSigner`) and **`@qorechain/pqc`** (ML-DSA-87). MIT licensed.
