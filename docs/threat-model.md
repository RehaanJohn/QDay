# Threat model

## Setting
QoreChain only accepts an EVM transaction from an account that has (a) a registered ML-DSA-87 key and (b) an open **EVM authorisation window**, which can only be opened by a transaction cosigned with that ML-DSA key. Transactions themselves are still signed with secp256k1.

**Attacker (Q-Day):** has recovered the victim's secp256k1 private key (for example from an exposed public key, with a CRQC). Does **not** have the victim's ML-DSA-87 key. Has their own funded, PQ-registered account.

## The gap
The account-layer check only runs on the **sender** of a transaction. Any contract that authenticates a user by verifying an ECDSA signature *inside the EVM* accepts a classical-only signature, whoever relays it:

| Path | Example |
|---|---|
| ERC-2612 `permit` | every OZ `ERC20Permit` token |
| raw `ecrecover` / `ECDSA.recover` | meta-tx vaults, Permit2-style signature transfers, EIP-712 order books |
| ERC-1271 | depends on what the smart wallet verifies |

The victim's account never transacts, so the PQ requirement never fires.

This gap is **not novel**. It's a known, ecosystem-wide migration problem (see the EIP-8151 discussion and ethresear.ch threads on PQ migration and ecrecover). Our contribution is a live demonstration on a chain that already enforces PQ at the account layer, a drop-in mitigation, and a scanner.

## What PQConsent fixes
- A classical-key-only attacker using `permit` against tokens that inherit `PQGatedPermit`.
- Any other signature path, **if** the contract calls `_consumeConsent(signer, digest)` before accepting the signature.

## What it does not fix
- Contracts that don't adopt it. Immutable deployments (DAI's permit, Uniswap Permit2) can't be upgraded.
- ERC-1271 wallets whose validator is classical.
- An attacker who has the ML-DSA key as well.
- Approvals already granted before Q-Day: `approve`d allowances remain spendable. Revoke them.

## Properties
- **Replay:** consent is bound to the full EIP-712 digest (owner, spender, value, nonce, deadline, chainId, contract) and is deleted when used.
- **Front-running:** consent is keyed by `msg.sender`, so a third party registering a digest only registers it for themselves.
- **Failure atomicity:** if `super.permit` reverts (bad signature, expired), the consumption reverts too, so consent isn't burned.
- **Revocation:** `revokeConsent(digest)` before use.

## Trust and enforcement dependency
Security relies entirely on QoreChain refusing EVM transactions from accounts with no PQ-opened window. Per the docs, the PQC rules are chain parameters under **governance control**. If governance relaxed EVM window enforcement, `registerConsent` would be no stronger than a classical signature.

Window scope matters too: a victim who leaves a broad, long EVM window open has, during that window, classical-key-equivalent security for *all* EVM txs. Keep windows short and scoped (`--allowed-targets`).

## UX cost
`permit` becomes two steps (registerConsent tx, then permit). **Gasless approvals are lost.** This is deliberate: a signature that never touches the PQ key can't be allowed to move funds.

## Gasless variant: `PQSignedPermit`
`permitPQ` verifies an ML-DSA-87 signature over the standard permit digest against the owner's **registered** key: Key Status precompile `0x…0a02`, then Verify precompile `0x…0a01`. Properties:
- **Replay:** nonce consumed via OZ `_useNonce`. The digest binds chainId, contract, spender, value and deadline.
- **Key source:** the pubkey is read from the chain's PQC module, never supplied by the caller, and must have `possessionProven`.
- **Fail-closed:** inactive precompiles return success with empty data, so return lengths are checked and the call reverts.
- **Dependency:** precompile activation is a governance parameter. It's active on testnet only as of Dec 2026. If governance deactivates them, `permitPQ` stops working (fails closed), and classical `permit` stays consent-gated.
- **Cost:** about 300k+ gas for the relayer.
