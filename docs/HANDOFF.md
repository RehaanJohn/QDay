# Teammate handoff (updated 02:00 IST, 3 Dec)

**Deadline: 05:29 IST (23:59 UTC 2 Dec).** The project page goes read-only at that moment.
**Code freeze: 03:30 IST.** After that we only do a fresh-clone test and fix docs.

## Submission status after Stage 2

- Both QCAI reports and the finding responses are in [AUDIT.md](AUDIT.md). Stage 2 scored 85/100, up from 75/100, with the same four findings. All 27 contract tests passed on the audited source.
- The [submission copy](submission.md), [cover](qoregap-cover.png), and [2:10 walkthrough](qoregap-demo.mp4) are ready for the signed-in project owner to use.
- The recorded Diana permit comes from the earlier deployment. A funded operator can follow the [audited deployment runbook](runbook.md#deploy-the-audited-token-with-existing-test-accounts) to produce new on-chain evidence.

The notes below record the original handoff.

## What changed (read this first)

1. **Category is now Post-Quantum dApp, not Protocol Builders.** Protocol Builders is meant for rollups and sidechains, and we'd miss most of its requirements. Post-Quantum dApp asks for "Scoped EVM window, pqcVerify, two-stage QCAI audit, Foundry or Hardhat tests". We have `pqcVerify` and Foundry tests. The scoped window is being added now. **The QCAI audit is yours (see below).**
2. **We also qualify for two awards.** Q-Day Survivor ($200): their example is "Vault resisting a leaked ECDSA key", which is our demo. Best AI-Native Build ($500): needs `AI_USAGE.md`, which the code side is writing.
3. **DONE: contract fixed and redeployed.** `PQSignedPermit` now signs `"qoregap-permit-v1|" || digest` instead of the raw digest (QoreChain's rule: never sign raw bytes with the ML-DSA key). **New PQPermitToken: `0xeec06149d831ade0b978dd0c7d4ae4dd0cb2d043`**, permitPQ tx `0x988c41f23124463948dcb7b74ed28c7adba492078db1999b6e1f0b148c8a560d`. The old `0xb403…719b` is obsolete, so don't use it anywhere.
4. **DONE: scoped windows.** Every window now uses `allowedTargets`. `demo/08-scoped-window.ts` (`npm run demo:scoped`) shows out-of-scope transfers and contract creation refused (README table C).
5. **DONE: README, `docs/submission.md` and the video script** are updated for Post-Quantum dApp. `AI_USAGE.md` is written. `docs/AUDIT.md` is a skeleton waiting for your QCAI reports.

## Your tasks, in order

### 1. QCAI two-stage audit (start NOW, it's a hard requirement)
- On the QoreChain platform, run a QCAI audit with the **"Ethereum (EVM/Solidity)"** setting on `contracts/src/` (PQSignedPermit.sol, PQGatedPermit.sol, PQConsent.sol, PQPermitToken.sol, GatedToken.sol, VulnerableToken.sol).
- A readiness of "Not scored" on EVM is expected and doesn't count against us.
- **Stage 1:** export or save the report as `docs/audit/stage1-report.md` (or .pdf/.json, whatever the platform gives). **Send the findings list to the code side right away** so they can be fixed or answered.
- **Stage 2:** once every Stage 1 finding is addressed (fixed, or answered with a reason), run QCAI again on the updated `contracts/src/`. Save it as `docs/audit/stage2-report.*`. Zero findings is NOT required.
- `docs/AUDIT.md` and the README link already exist. Drop the reports into `docs/audit/` and send the Stage 1 findings. The code side fills in the mapping table.
- If you can't find how to trigger QCAI within 15 min, tell the code side right away.

### 2. Project page (text is final, fill it in now)
- **Category:** Post-Quantum dApp.
- **Name, description, how-it's-made:** copy from `docs/submission.md`. It's being rewritten for the new category, and it's final now.
- **Kits:** tick ONLY `@qorechain/sdk` and `@qorechain/pqc`. The jury verifies kits from our dependency files, and nothing else is in the repo.
- **Testnet addresses:** victim `qor13q76jes3598y6vwpxv455crms5zkr2w6dyxj3t`, attacker/relayer `qor1tmg3w8nkefcn0x0zatekdzt8qfjx0rpgrlrlmh`, plus PQPermitToken `0xeec06149d831ade0b978dd0c7d4ae4dd0cb2d043`.
- Only the diana testnet counts. Don't mention mainnet as working.

### 3. Cover image
- At least **1200x675**. Suggested text: "QoreGap: gasless approvals, post-quantum native", a small "ML-DSA-87 · QoreChain testnet" line, dark background. Don't use QoreChain's logo as if it were ours.

### 4. Video (max 3:00, can record now)
- **There's now a UI:** `npm run dev` → http://localhost:5173. Record the browser: show the owner and relayer cards (ML-DSA keys registered, relayer window scoped to 4 contracts), click **Sign with ML-DSA-87 & relay** (the allowance goes up, the tx link opens in the explorer), then click the three attacker buttons (all BLOCKED). That's the core of the video, and the terminal commands below are optional.
- The relayer window lasts about 1h. If the page says "relayer's EVM window is closed", run `npm run setup -- window-attacker`.
- The script is in `docs/submission.md` (updated for the new category). Record the terminal running `npm run demo:check`, `npm run demo:attack`, `npm run demo:pq` and `npm run demo:scoped`, then open the `pqPermit` tx in https://explore.qore.network (Testnet toggle).
- The code side can run the commands live while you screen-record, if that's easier.

## Don't claim (anywhere: page, video, cover)
- That QoreChain is vulnerable. Its gate held in every test.
- That the in-contract signature gap is novel (EIP-8151 discusses it).
- That the owner's flow is "gasless" with no caveat. The owner pays nothing and opens no window, but the **relayer** needs its own PQ key and window.
- That it works on mainnet today. The PQC precompiles are testnet-only.
- That the scanner is sound or complete. It's a heuristic.
- Any kit we don't actually use.

## Rules
- **Never commit `.env`** or paste any key anywhere.
- Repo work is on `main` only. Coordinate commits with Jonathan; don't push over his work.
- Commits only count from 4 Nov. Both of us should have real commits on `main`.
