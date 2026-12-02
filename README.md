# QoreGap: closing the `ecrecover` hole in post-quantum EVM accounts

> **Build Before Q-Day** · Protocol Builders · QoreChain testnet (`qorechain-diana`, EVM chainId 9800)

QoreChain requires an ML-DSA-87 key (via an EVM authorisation window) before an account can send an EVM transaction. But many contracts authenticate users with a signature verified **inside** the EVM: ERC-2612 `permit`, EIP-712 orders, Permit2-style flows, `ecrecover`. A Q-Day attacker holding only a victim's **classical** key can sign a permit offline, and **any** account can relay it. The victim's account never transacts, so the PQ requirement never fires.

QoreGap:
1. **Proves it on testnet** with real tx hashes: a PQ-protected account is drained through `permit`.
2. **Fixes it** with `PQConsent` / `PQGatedPermit`, a drop-in Solidity mixin. A classical signature only counts after the owner pre-registers its digest in a normal (on QoreChain, PQ-authorised) transaction.
3. **Finds it** with `qoregap-scan`, a heuristic scanner that lists signature-auth paths in any Solidity codebase.

**Honest framing:** this gap is publicly known and under discussion for Ethereum (EIP-8151, ethresear.ch). Our contribution is a working exploit-and-fix on a chain that already enforces PQ at the account layer, plus tooling. The fix **costs gasless approvals**. See [docs/threat-model.md](docs/threat-model.md).

## On-chain evidence (testnet)

<!-- filled from deployments/testnet.json -->
| What | Hash / address |
|---|---|
| VulnerableToken | `TBD` |
| GatedToken | `TBD` |
| V sends a tx with stolen classical key | refused: `no open EVM authorisation window` |
| Attack on VulnerableToken (permit → transferFrom) | `TBD` |
| Same attack on GatedToken (reverts `NoPQConsent`) | `TBD` |
| V registers consent (PQ-windowed tx) | `TBD` |
| Legit permit after consent | `TBD` |
| PQPermitToken | `TBD` |
| Gasless `permitPQ` verified by ML-DSA precompile | `TBD` |

Explorer: https://explore.qore.network (Testnet toggle).

## The fix in one line

```solidity
contract MyToken is ERC20, PQGatedPermit {   // was: ERC20, ERC20Permit
    constructor() ERC20("My", "MY") ERC20Permit("My") {}
}
```

```solidity
// owner, in a normal tx (PQ-authorised on QoreChain):
token.registerConsent(token.permitDigest(owner, spender, value, token.nonces(owner), deadline));
// anyone, later:
token.permit(owner, spender, value, deadline, v, r, s);   // consumes consent, single use
```

For other signature paths (vaults, order books), inherit `PQConsent` and call `_consumeConsent(signer, digest)` before accepting the signature.

## Bonus: gasless *and* post-quantum (`PQSignedPermit`, testnet)

The consent fix costs the gasless UX. `PQSignedPermit` gets it back. The owner signs the **same EIP-712 permit digest** with their **ML-DSA-87** key, offline. Anyone relays `permitPQ(...)`, and the contract verifies the signature on-chain against the key registered in QoreChain's PQC module, using the chain's precompiles:

| Precompile | Used for |
|---|---|
| `0x…0a02` `pqcKeyStatus(address)` | fetch the owner's registered ML-DSA pubkey (requires `possessionProven`) |
| `0x…0a01` `pqcVerify(pubkey, sig, msg)` | verify the 4627-byte ML-DSA-87 signature over the 32-byte digest |

```solidity
contract MyToken is ERC20, PQSignedPermit { ... }   // classical permit consent-gated, permitPQ gasless
```

- Signatures come from `@qorechain/pqc` (`mldsa87.sign(sk, digest)`). We checked byte-compatibility against the live testnet precompile (`npm run probe:pqc`).
- **Fails closed:** an inactive precompile returns success with empty data (as on mainnet today), so every return length is checked and the call reverts `PQPrecompileUnavailable`.
- Costs about 300k+ gas for the relayer, because of the 2.6KB pubkey and 4.6KB signature.
- **Caveat:** the precompiles are **active on testnet only** (governance proposal 21), so this variant isn't deployable on mainnet yet.
- Node quirk we hit: under `eth_call` **state overrides**, the testnet node reports the PQC precompiles as inactive from contract context, while plain calls work. Don't use overrides to test this.

## Quickstart

Requirements: Node ≥ 20, [Foundry](https://getfoundry.sh).

```bash
npm install
cd contracts && forge install foundry-rs/forge-std --no-git && cd ..
npm run test:contracts         # Foundry tests: attack, fix, single-use, replay, revoke, expiry, front-run, fuzz
npm run scan -- contracts/src scanner/fixtures
```

### Run the testnet demo
See [docs/runbook.md](docs/runbook.md) for account creation, ML-DSA registration and EVM windows (`qorechaind` release binary). Then:

```bash
cp .env.example .env           # test keys only
npm run build:contracts && npm run deploy
npm run demo:check             # PQ key status via precompile 0x…0a02
npm run demo:attack            # 1) direct tx as V refused  2) permit drain succeeds
npm run demo:gated             # same attack reverts NoPQConsent
npm run demo:legit             # V registers consent, permit works
npm run demo:pq                # gasless: V's ML-DSA-signed permit, verified on-chain; forged PQ sig rejected
```

## Scanner

```
npx tsx scanner/qoregap-scan.ts <paths...> [--json] [--no-color]
```

| Pattern | Severity |
|---|---|
| `ecrecover(` | Critical |
| `ECDSA.recover` / `tryRecover` | Critical |
| `ERC20Permit` / `permit(` | High |
| `isValidSignature` / `SignatureChecker` | High |
| `EIP712` / `_hashTypedDataV4` | Medium |
| `PQConsent` / `_consumeConsent` / `PQSignedPermit` / `pqcVerify` in the same function or contract | → Mitigated |

Exits 1 on any unmitigated Critical/High finding, so it works as a CI gate. **It is a heuristic** (regex plus brace matching, no parser): it finds candidates, and a human must triage them. It is not sound or complete.

## Layout

```
contracts/src/    PQConsent.sol, PQGatedPermit.sol, PQSignedPermit.sol,
                  VulnerableToken.sol, GatedToken.sol, PQPermitToken.sol
contracts/test/   Foundry tests (20: attack, consent fix, PQ-signed permit with mocked precompiles, fuzz)
scanner/          qoregap-scan.ts + fixtures (raw ecrecover vault, Permit2-like, ERC-1271, safe)
demo/             viem scripts 00-04 + keys.ts
deployments/      testnet.json (addresses + tx hashes)
docs/             threat-model.md, runbook.md
```

## Limits
- Only protects contracts that adopt it. Immutable contracts (DAI, Permit2) can't.
- `PQGatedPermit`: no gasless permit. Two steps: consent tx, then permit. `PQSignedPermit` restores gasless, but only where the PQC precompiles are active (testnet today).
- Security depends on QoreChain's EVM-window enforcement, which is governance-controlled.
- The scanner is heuristic.

## Credits
OpenZeppelin Contracts v5 (ERC20, ERC20Permit, EIP712) · Foundry / forge-std · viem · QoreChain docs and `qorechaind`. MIT licensed.
