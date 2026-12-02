# QoreGap: gasless approvals for post-quantum EVM accounts

> **Build Before Q-Day** · Protocol Builders · live on QoreChain testnet (`qorechain-diana`, EVM chainId 9800)

**The problem.** On QoreChain, an EVM transaction is only accepted from an account that has an ML-DSA-87 key and a PQ-signed **EVM authorisation window**. Contracts that verify a classical signature *inside* the EVM (ERC-2612 `permit`, Permit2, EIP-712 orders, meta-transactions) used to bypass that check, because the signer never sends a transaction. A Q-Day attacker holding only the classical key could drain the account. QoreChain **v3.2.8** closed this: in-contract `ecrecover` now only succeeds while the signer's own window is live.

**We verified that gate on testnet**, with real transactions. The permit drain is blocked when the victim's window is closed and when it is used up. The cost is that **every gasless approval on QoreChain now needs the owner to open a PQ-signed window first.** "Sign once, let someone else pay" no longer works.

**QoreGap brings gasless approvals back, post-quantum native:**

1. **`PQSignedPermit`**: the owner signs the standard ERC-2612 permit digest with **ML-DSA-87**, offline. Anyone relays `permitPQ(...)`. The contract fetches the owner's *registered* key from QoreChain's PQC module and verifies the signature on-chain through the chain's PQC precompiles. There's no `ecrecover`, no window, and the owner sends nothing. One line to adopt: `contract MyToken is ERC20, PQSignedPermit`.
2. **`PQConsent` / `PQGatedPermit`**: a portable fallback for chains *without* a protocol gate (Ethereum today). A classical signature only counts after the owner registers that exact digest in a normal tx.
3. **`qoregap-scan`**: finds every signature-auth path in a Solidity codebase, which on QoreChain is every flow that now needs a window, and marks the ones already migrated.
4. **SDK-only testnet harness**: unified accounts, ML-DSA registration with proof of possession, and EVM window open/close, all from TypeScript with `@qorechain/sdk`. No CLI needed.

## On-chain evidence (testnet)

Victim **V** `0x883dA96611a14E4d31c1332B4a607b850561a9DA` / `qor13q76jes3598y6vwpxv455crms5zkr2w6dyxj3t`: ML-DSA-87 registered, holds the tokens.
Attacker **A** `0x5ed1171E76Ca713799e2EAf36689670264678C28` / `qor1tmg3w8nkefcn0x0zatekdzt8qfjx0rpgrlrlmh`: own PQ account, **also holds V's classical key** (simulated Q-Day).
Everything is in [`deployments/testnet.json`](deployments/testnet.json). Explorer: https://explore.qore.network (Testnet toggle).

**Contracts:** PQPermitToken `0xb4031cfab112838fed127d2c0dbdc37b6ee9719b` · GatedToken `0xc9c955d54ded7c1509a5309d8bc5e1862ee65cac` · VulnerableToken (plain OZ) `0x9a57b50236e9c4306f8921e81d66782cc77906cf`, `0x17613338d5aea829167307493eb5c2aeef00eb66`

### A. The gasless PQ permit works

| What | Result | Tx |
|---|---|---|
| V signs a permit with ML-DSA-87 offline. Relayer calls `permitPQ`. **V sends nothing, V's window closed** | ok: allowance 100, 270k gas | `0x29c85480e2b521dd3dfb5347662a2d3985e54db50ebd4fbbc8eb167052467845` |
| A calls `permitPQ` with a forged ML-DSA signature | reverted `InvalidPQSignature` | eth_call (`npm run demo:pq`) |
| A uses classical `permit` on PQ-protected tokens | reverted `NoPQConsent` | `0xf2a7b9e5f5059ece71d9d5a4088e0a5de6ce7c14e489d99a3963355a92372410` |

### B. QoreChain's `ecrecover` window gate, measured

| Victim's window | A sends a tx **as V** (classical key) | A relays a classical **permit** signed with V's key |
|---|---|---|
| **closed** | refused `no open EVM authorisation window` | **blocked** `ECDSAInvalidSignature`: `0xc920548549437702d4ba1f209fec086d261d061acf01d69ad4f39c9027df0e56` |
| **exhausted** (1-tx window, tx used `0x66afb652…a0ed`, 597 blocks left) | refused `EVM authorisation window exhausted` | **blocked** `ECDSAInvalidSignature` (eth_call) |
| **live** (opened `F1E6094C…58839`) | accepted (by design: the window authorises V's account) | **succeeds**: V drained, permit `0x2228745b…7585`, transferFrom `0xe2d808d2…c97c` |

Takeaway: the gate is sound. Your classical key only counts inside a window you opened with your PQ key. But it also means a classical `permit` is never gasless on QoreChain. Even our consent-gated token holds during a live window (`NoPQConsent`, `0xdc0f1407af250babf0fa7ba62e51191261ae01d9dd3658e8d312b68d999ee617`).

## How `PQSignedPermit` works

```solidity
contract MyToken is ERC20, PQSignedPermit {
    constructor() ERC20("My", "MY") ERC20Permit("My") {}
}
```

```ts
// owner, offline: no tx, no window
const digest = await token.read.permitDigest([owner, spender, value, nonce, deadline]); // EIP-712, ERC-2612 struct
const sig = mldsa87.sign(pqSecretKey, hexToBytes(digest));                             // @qorechain/pqc, 4627 bytes
// anyone:
await token.write.permitPQ([owner, spender, value, deadline, toHex(sig)]);
```

| Step | Precompile |
|---|---|
| Fetch the owner's registered ML-DSA pubkey (requires `registered && possessionProven`) | `0x…0a02` `pqcKeyStatus(address)` |
| Verify the signature over the 32-byte digest | `0x…0a01` `pqcVerify(pubkey, sig, msg)` |

- **Same digest as ERC-2612:** same nonce space and domain, and replay-protected by OZ `_useNonce`.
- **The key comes from the chain, never from the caller,** so a relayer can't substitute a key.
- **Fails closed:** an inactive precompile returns success with empty data (mainnet today), so return lengths are checked and the call reverts `PQPrecompileUnavailable`.
- **Cost:** about 270k gas for the relayer (2.6KB pubkey and 4.6KB signature).
- **Classical `permit` stays consent-gated** (inherited from `PQGatedPermit`), so the token is safe on chains without QoreChain's gate too.
- **Caveat:** the PQC precompiles are **active on testnet only** (governance proposal 21). Mainnet needs the same proposal.

## Quickstart

Requirements: Node ≥ 20, [Foundry](https://getfoundry.sh).

```bash
npm install
cd contracts && forge install foundry-rs/forge-std --no-git && cd ..
npm run test:contracts                       # 20 Foundry tests
npm run scan -- contracts/src scanner/fixtures
npm run probe:pqc                            # checks @qorechain/pqc signatures against the live testnet precompile
```

### Reproduce the testnet demo

No CLI is needed. Accounts, ML-DSA registration and windows all go through `@qorechain/sdk` ([docs/runbook.md](docs/runbook.md)).

```bash
npm run setup -- init                  # fresh TEST identities -> .env (secp256k1 seed + independent PQC secret per actor)
npm run setup -- status                # fund both qor1 addresses at https://dashboard.qorechain.io/faucet
npm run setup -- register              # ML-DSA-87 + proof of possession (each account's first tx)
npm run setup -- window-attacker       # attacker/relayer needs a window to send EVM txs
npm run build:contracts && npm run deploy
npm run demo:check                     # PQ key status read via precompile 0x…0a02
npm run demo:pq                        # A: gasless ML-DSA permit
npm run demo:attack                    # B: window closed, drain blocked by QoreChain
npx tsx demo/07-exhausted-window.ts    # B: window used up, drain still blocked
npm run demo:gated                     # PQ-protected token refuses classical permit
```

`demo:race` / `demo:legit` (with `setup -- window-victim` / `close-victim` around them) reproduce the live-window row and the consent flow.

## Scanner

```
npx tsx scanner/qoregap-scan.ts <paths...> [--json] [--no-color]
```

Lists every in-contract signature-auth path. On QoreChain, each of these needs the signer's live window, which breaks gasless UX. On chains without a gate, each is a Q-Day takeover path. Paths already behind `PQConsent` / `PQSignedPermit` / `pqcVerify` are marked mitigated.

| Pattern | Severity |
|---|---|
| `ecrecover(` · `ECDSA.recover` / `tryRecover` | Critical |
| `ERC20Permit` / `permit(` · `isValidSignature` / `SignatureChecker` | High |
| `EIP712` / `_hashTypedDataV4` | Medium |

Exits 1 on unmitigated Critical/High findings, so it works as a CI gate. **It is a heuristic** (regex plus brace matching): it finds candidates, and a human must triage them. It is not sound or complete.

## Layout

```
contracts/src/    PQSignedPermit.sol, PQGatedPermit.sol, PQConsent.sol, PQPermitToken.sol, GatedToken.sol, VulnerableToken.sol
contracts/test/   20 Foundry tests (PQ permit with mocked precompiles, consent, attack, fuzz)
scanner/          qoregap-scan.ts + fixtures (raw ecrecover vault, Permit2-like, ERC-1271, safe)
demo/             setup.ts + qore.ts (SDK: accounts, PQC registration, windows), 00-07 scenario scripts
deployments/      testnet.json: every address and tx hash
docs/             threat-model.md, runbook.md, submission.md
```

## Limits and notes

- `PQSignedPermit` needs the PQC precompiles. They're active on testnet only. On mainnet it fails closed until governance enables them.
- Only contracts that adopt it benefit. Immutable contracts (DAI, Permit2) can't. Their users need a window per approval.
- On QoreChain, `PQGatedPermit`'s classical `permit` must land while the owner's window is live, because the protocol gate applies on top.
- We didn't test the gate on mainnet with a PQ-registered account. In one `eth_call` probe from a non-registered key, mainnet `ecrecover` recovered normally.
- Node quirk: under `eth_call` state overrides, the testnet node reports the PQC precompiles as inactive from contract context. Plain calls work.
- The scanner is heuristic.

## Credits

OpenZeppelin Contracts v5 (ERC20, ERC20Permit, EIP712, Nonces) · Foundry / forge-std · viem · QoreChain kits: **`@qorechain/sdk`** (unified eth-native accounts, `buildRegisterPqcKeyMsg`, `signProofOfPossession`, `openEvmWindowMsg`, `EthNativeSigner`) and **`@qorechain/pqc`** (ML-DSA-87). MIT licensed.
