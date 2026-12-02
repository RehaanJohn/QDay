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
| EVM windows were unscoped | All demo windows use `allowedTargets` (our contracts only). The deploy window is short-lived and closed after use | README table C, `demo/08-scoped-window.ts` |

## Stage 1 findings → response

| # | Finding (QCAI) | Severity | Response | Change |
|---|---|---|---|---|
| | *(fill in from the Stage 1 report)* | | Fixed / Acknowledged, with reason | file:line or tx |

## Stage 2

*(summary of the Stage 2 run: which Stage 1 findings are gone, and any remaining ones with reasons. Zero findings is not required.)*
