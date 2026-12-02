# Threat model

## Setting
QoreChain only accepts an EVM transaction from an account that has a registered ML-DSA-87 key **and** a live **EVM authorisation window**, opened by a Cosmos-lane transaction cosigned with that ML-DSA key. EVM transactions themselves are still secp256k1-signed.

**Attacker (Q-Day):** has the victim's secp256k1 private key (for example recovered from an exposed public key). Does **not** have the victim's ML-DSA-87 key. Has their own funded PQ account.

## In-contract signatures, and QoreChain's gate
Contracts that authenticate by verifying a signature inside the EVM (ERC-2612 `permit`, Permit2, EIP-712 orders, meta-transactions) never see the signer send a transaction, so the account-layer check alone doesn't cover them. QoreChain v3.2.8 added a gate: in-contract `ecrecover` for an account with a PQ key succeeds only while that account's window is live and admits the verifying contract.

**Measured on testnet** (see README table B):

| Victim window | Direct tx as V | Classical permit relayed by A |
|---|---|---|
| closed | refused | blocked (`ecrecover` → `address(0)`) |
| exhausted (tx budget used, blocks left) | refused | blocked |
| live | accepted | accepted |

So inside a live window the classical key is authoritative *by design*, for direct txs and signatures alike. Outside it, the gate holds. We found no way past it via `ecrecover`.

**Consequence for UX:** a classical permit only counts if the owner first sends a PQ-signed window transaction (permits granted inside the window persist after it closes). So the owner pays and transacts. That's the problem `PQSignedPermit` solves.

## `PQSignedPermit`
- **Authorisation:** an ML-DSA-87 signature over `"qoregap-permit-v1|" || EIP-712 permit digest` (`pqPermitMessage`), verified by precompile `0x…0a01` against the key returned by `0x…0a02` for `owner`. Requires `registered && possessionProven`.
- **Key substitution:** impossible. The pubkey is read from chain state, not supplied by the caller.
- **Replay:** OZ `_useNonce(owner)`. The digest binds chainId, contract, spender, value, nonce and deadline.
- **Cross-context signatures:** the account's ML-DSA key also signs its Cosmos/hybrid transactions. QoreChain says never to sign raw bytes with it outside reserved domains, so permit messages carry the ASCII prefix `qoregap-permit-v1|` (50 bytes in total). A signature over the bare digest is rejected (`test_rawDigestSignatureRejected`). The prefix differs from QoreX's `qorechain-msg-v1|`, and chain sign docs are protobuf, so they don't share a prefix with it.
- **Relayer:** any PQ account with an EVM window. Its window is scoped (`allowedTargets`) to the token contracts, so a compromised relayer key can't use the window elsewhere or deploy contracts (measured: README table C). The relayer can't change spender, value or deadline, because they're signed.
- **Expiry:** checked before verification.
- **Front-running:** a signed permit can be submitted by anyone. The outcome is the same allowance, so nothing is lost, but a bundled `permitPQ`+`transferFrom` should tolerate an already-applied permit (standard ERC-2612 advice).
- **Fail-closed:** inactive precompiles return success with empty data, so return lengths are checked and the call reverts.
- **Q-Day attacker:** has no ML-DSA key, so `InvalidPQSignature` (demonstrated). The classical `permit` path is consent-gated, so `NoPQConsent` (demonstrated).
- **Dependencies:** precompile activation is a governance parameter (`active_static_precompiles`, testnet proposal 21). It's not active on mainnet as of Dec 2026. If it's deactivated, `permitPQ` stops working (fails closed) and nothing becomes exploitable.
- **ML-DSA key compromise:** out of scope. Same as compromising the account itself.

## `PQConsent` / `PQGatedPermit` (portable fallback)
A classical signature counts only after the owner registers its exact digest with `registerConsent` in an account-authorized transaction. This protects the relayed signature path against signatures lacking consent. It assumes an adversary cannot send owner transactions. A compromised classical key can still authorize owner transactions on classical-only chains and during a QoreChain window that admits the relevant contract.
- **Replay:** digest-bound and single use.
- **Front-running:** keyed by `msg.sender`.
- **Failure atomicity:** consumption reverts if `super.permit` reverts.
- **Cost:** two steps, no gasless.
- On QoreChain the protocol gate also applies, so the `permit` must land inside the owner's window.

## What this does not fix
- Contracts that don't adopt it. Immutable contracts (DAI, Permit2) keep needing a window per approval on QoreChain, and remain exposed on ungated chains.
- Allowances granted before Q-Day. They stay spendable, so revoke them.
- Signature verification that doesn't use precompile `0x01` (pure-Solidity ECDSA, P-256 passkey verifiers) isn't covered by QoreChain's `ecrecover` gate as far as the docs say. We didn't test this. The scanner doesn't detect pure-Solidity verifiers.
- ERC-1271 wallets whose own validator is classical.
