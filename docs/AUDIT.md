# QCAI audit (two stages)

Scope: `contracts/src/` (PQSignedPermit.sol, PQGatedPermit.sol, PQConsent.sol, PQPermitToken.sol, GatedToken.sol, VulnerableToken.sol). Setting: **Ethereum (EVM/Solidity)**. A readiness of "Not scored" is expected on EVM.

Both stages were run in the [QoreChain Contract Auditor](https://dashboard.qorechain.io/audit) using the same Ethereum setting. The dated exports are in `docs/audit/`.

| Stage | Status | Source revision |
|---|---|---|
| 1 | [Report PDF](audit/stage1-report.pdf), 3 Dec 2026. 75/100, Medium risk, 4 findings. | `9cf9294` |
| 2 | [Report PDF](audit/stage2-report.pdf), 3 Dec 2026. 85/100, Medium risk, 4 findings. | Stage 1 source plus the precompile validation changes below. Source bundle SHA-256 starts with `fc9ca5a64dbc`. |

## Fixes made before Stage 1 (self-review against QoreChain docs)

| Issue | Fix | Evidence |
|---|---|---|
| ML-DSA key signed the raw 32-byte EIP-712 digest, against QoreChain's "never sign raw bytes outside reserved domains" | Signed message is now `"qoregap-permit-v1|" || digest` (`pqPermitMessage`) | `test_rawDigestSignatureRejected`, `test_pqPermitMessageLayout`, testnet `permitPQ` `0x988c41f2…560d` |
| EVM windows were unscoped | Demo transaction windows use `allowedTargets` (our contracts only). Contract creation uses a separate, short-lived unscoped window that is closed after deployment. | README table C, `npm run demo:scoped` |

## How `permitPQ` verifies an approval

- [`pqPublicKey`](../contracts/src/PQSignedPermit.sol) calls `pqcKeyStatus` at `0x0a02`. It retrieves the owner's key from chain state and requires registration, proof of possession, algorithm ID 1, and a 2,592-byte key. This matches the [QoreChain precompile ABI](https://docs.qorechain.io/developer-guide/evm-precompiles/). `test_noRegisteredKeyFails` and `test_possessionNotProvenFails` cover the registration requirements.
- `_pqVerify` calls `pqcVerify` at `0x0a01` with that key and the domain-separated permit message. The allowance changes only after a successful verification. `test_wrongKeyFails`, `test_tamperedParamsFail`, `test_replayFails`, and `test_inactivePrecompileFailsClosed` exercise the rejection paths.

## Self-review: expected findings and our position

Written before Stage 1 so the response mapping goes fast. Each one moves into the table below if QCAI raises it.

| Topic | Position |
|---|---|
| Floating pragma `^0.8.24` | The repository build pins Solidity 0.8.24 in `foundry.toml`. Revisit the source pragma if QCAI raises it. |
| `permitPQ` front-running | Anyone can submit a signed permit first. The result is identical (the same allowance, the nonce consumed), so no funds are at risk. An integrator that bundles `permitPQ` + `transferFrom` should tolerate the permit already being applied (check the allowance first, or try/catch), the same as for ERC-2612. |
| ERC-20 approve race | Inherited from ERC-20 `approve` semantics, unchanged. Owners can sign a 0 permit first. |
| Precompile dependency / availability | Fails closed: return lengths are checked and the call reverts `PQPrecompileUnavailable`. Tested by `test_inactivePrecompileFailsClosed`. Testnet-only today, as documented. |
| Unchecked low-level `staticcall` | Both calls check `ok` and the return length before decoding. |
| Key substitution | Pubkey is read from chain state (`0x…0a02`), never from calldata. Requires `registered && possessionProven`. |
| `PQGatedPermit` consent tied to the current nonce | Consent is for an exact digest, which includes the nonce. If the nonce moves on first (another permit), the stale consent can't be used, so the owner registers again. Fails safe. |
| `revokeConsent` emits for absent entries | Harmless event noise. Acknowledged. |
| `VulnerableToken` uses plain `permit` | **Intentional** demo baseline ("before"). Not for production. On QoreChain the protocol's ecrecover gate still protects it (README table B). |
| Gas cost of `permitPQ` (~271k) | Inherent to ML-DSA-87 (2.6 KB pubkey, 4.6 KB signature). Paid by the relayer. |

## Stage 1 findings → response

| # | Finding (QCAI) | Severity | Response | Evidence |
|---|---|---|---|---|
| 1 | Missing Access Control in Permit Function | High | Permissionless relay is intentional under [ERC-2612](https://eips.ethereum.org/EIPS/eip-2612#specification). The owner must register consent for the exact digest, and OpenZeppelin verifies the owner's signature, deadline and nonce. The caller cannot provide consent for another owner. | `test_b_permitWithConsentSucceedsFromUnrelatedRelayer`, `test_a_permitWithoutConsentReverts`, `test_frontRun_cannotRegisterForOthers` |
| 2 | Unverified Precompile Calls | Medium | Fixed. Both calls already checked success and return length. The key-status response now validates the ABI flags, algorithm field, byte offset and padded key length before decoding. Only a proven, registered ML-DSA-87 key is usable. The verifier accepts canonical boolean words only. | `test_keyStatusRejectsTruncatedKey`, `test_keyStatusRejectsInvalidOffset`, `test_keyStatusRejectsUnsupportedAlgorithm`, `test_keyStatusRejectsWrongKeySize`, `test_verifyRejectsNonBooleanAndLeavesAllowanceAndNonceUnchanged` |
| 3 | Potential Front-Running Vulnerability | Low | Acknowledged. An early relay applies the signed allowance to the same spender with the same amount and consumes the nonce once. The second submission can revert, so an integrator that bundles a permit with another action should account for an already-applied allowance. A delay would add an execution step without addressing the relay-ordering behavior. | `test_replayFails` now uses distinct relayers and checks that the allowance and nonce stay unchanged on rejection. |
| 4 | ERC-20 Permits Not Fully Implemented | Info | The classical path exposes `permit`, `nonces` and `DOMAIN_SEPARATOR` through OpenZeppelin, with an intentional consent prerequisite. Standard clients need that additional step. `permitPQ` is a separate extension. | `test_permitDigestMatchesEIP712` checks the domain and digest. `test_b_permitWithConsentSucceedsFromUnrelatedRelayer` checks the `Approval` event and nonce. Existing expiry and consent tests check rejection. |

## Stage 2

The score rose from 75 to 85. QCAI repeated all four finding topics at the same severities. Its second report lists no additional finding topics. The Stage 1 responses above apply to the updated source as follows.

- **High, permit caller access.** Any caller may relay a permit. The owner must register the exact digest and provide a valid signature. The third-party relay and consent rejection tests verify this behavior.
- **Medium, precompile calls.** The updated code explicitly checks success, ABI layout, registration, proof of possession, algorithm, key size and the verifier's boolean return. The checks fail closed when the precompiles are unavailable or return malformed data. Availability remains a QoreChain dependency.
- **Low, early relay.** The signed spender and allowance stay fixed and the nonce permits a single successful submission. The replay test covers a second relayer. Bundling clients should handle a permit that has already been applied.
- **Info, ERC-2612 behavior.** The inherited interface and permit semantics are tested. Classical permits require prior consent, so clients must account for that additional prerequisite.

Stage 2 source bundle SHA-256: `fc9ca5a64dbc22d1f0d0bdbef08ae4730742222ab0a5bebe613d4d0f1a32c4ee`.

All 27 Foundry tests passed with Solidity 0.8.24. Read-only Diana queries confirmed the expected key-status ABI layout for both a proven ML-DSA-87 registration and an unregistered address.

The recorded Diana deployment and permit transaction predate the Stage 1 hardening. The existing deployment remains evidence for the earlier version. A fresh deployment and permit receipt are needed to show the hardened bytecode running on-chain.
