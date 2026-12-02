# AI usage

QoreGap was built by a two-person team working with an AI coding agent (Claude Code, Anthropic's Claude Opus model) in the terminal. This file says what the AI did, what the humans did, and how we checked the AI's work.

## What the AI did
- **Code.** Drafted the Solidity contracts (`PQConsent`, `PQGatedPermit`, `PQSignedPermit`, the demo tokens), the 22 Foundry tests, the TypeScript demo harness (`demo/`), and the scanner (`scanner/qoregap-scan.ts`).
- **SDK integration.** Read the `@qorechain/sdk` and `@qorechain/pqc` type definitions and READMEs in `node_modules` to wire up unified accounts, ML-DSA-87 registration with proof of possession, and EVM windows, including `allowedTargets` scoping, without the CLI.
- **Testnet runs.** Ran every demo against `qorechain-diana` and recorded addresses and tx hashes in `deployments/testnet.json`.
- **Research and review.** Read the QoreChain docs and hackathon rules, and critiqued our own design against them.
- **Docs.** Drafted the README, threat model, runbook, submission text and this file.

## What the humans did
- Chose the problem and the project direction, and made every pivot decision.
- Funded accounts from the faucet, installed tooling, and reviewed and committed all changes (the agent was told never to commit or push).
- Ran the QCAI audit on the QoreChain platform, made the video, cover and project page.

## Where the AI got it wrong, and how we caught it
Every claim in the README is tied to a testnet transaction or a Foundry test, because the AI's first guesses were wrong more than once:
- **The original pitch was wrong.** The plan assumed a stolen classical key could drain a permit token on QoreChain. On testnet the attack reverted with `ECDSAInvalidSignature`. That's how we found QoreChain v3.2.8's `ecrecover` window gate, and we pivoted from "exploit" to "restore gasless approvals".
- **An overstated claim.** The AI first wrote that a live window left a "race" gap. Testing an exhausted window (blocked) showed the gate was tighter than claimed, and the README was rewritten.
- **A PQ correctness flaw.** The first `PQSignedPermit` signed the raw 32-byte digest with the account's ML-DSA key, which breaks QoreChain's rule against signing raw bytes outside reserved domains. A self-review against the docs caught it. The fix (the `qoregap-permit-v1|` prefix) is tested and redeployed.
- **Wrong hackathon category.** Checking the rules moved us from Protocol Builders to Post-Quantum dApp, and made us add scoped windows and the QCAI audit.
- **Tooling quirks**, found by running things rather than assuming: the PQC REST status returns `200` with `found:false`, and the node reports the PQC precompiles as inactive under `eth_call` state overrides.

## Guardrails we used
- Test keys only, generated into a gitignored `.env`. Keys were never pasted into chat.
- No AI commits, pushes or branches. A human reviewed every change before committing.
- A "don't claim" list (`docs/submission.md`) to keep the AI's writing from overstating the results.
