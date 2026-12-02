# QCAI audit (two stages)

Scope: `contracts/src/` (PQSignedPermit.sol, PQGatedPermit.sol, PQConsent.sol, PQPermitToken.sol, GatedToken.sol, VulnerableToken.sol). Setting: **Ethereum (EVM/Solidity)**. A readiness of "Not scored" is expected on EVM.

| Stage | Report | Code audited |
|---|---|---|
| 1 | [audit/stage1-report](audit/) *(pending)* | `main` before the fixes below |
| 2 | [audit/stage2-report](audit/) *(pending)* | `main` after every Stage 1 finding was handled |

## Fixes made before Stage 1 (self-review against QoreChain docs)

| Issue | Fix | Evidence |
|---|---|---|
| ML-DSA key signed the raw 32-byte EIP-712 digest, against QoreChain's "never sign raw bytes outside reserved domains" | Signed message is now `"qoregap-permit-v1|" || digest` (`pqPermitMessage`) | `test_rawDigestSignatureRejected`, `test_pqPermitMessageLayout`, testnet `permitPQ` `0x988c41f2…560d` |
| EVM windows were unscoped | All demo windows use `allowedTargets` (our contracts only). The deploy window is short-lived and closed after use | README table C, `demo/08-scoped-window.ts` (`npm run demo:scoped`) |

## Self-review: expected findings and our position

Written before Stage 1 so the response mapping goes fast. Each one moves into the table below if QCAI raises it.

| Topic | Position |
|---|---|
| Floating pragma `^0.8.24` | Built with exactly 0.8.24 (`foundry.toml`). Pin to `0.8.24` in the Stage 1 fix batch. |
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

| # | Finding (QCAI) | Severity | Response | Change |
|---|---|---|---|---|
| | *(fill in from the Stage 1 report)* | | Fixed / Acknowledged, with reason | file:line or tx |

## Stage 2

*(summary of the Stage 2 run: which Stage 1 findings are gone, and any remaining ones with reasons. Zero findings is not required.)*
