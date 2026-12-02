# Testnet runbook

## Fast path: SDK, no CLI (recommended)

```bash
npm run setup -- init             # fresh TEST identities into .env (seed + independent PQC secret per actor)
npm run setup -- status           # prints qor1 addresses
#   -> fund BOTH qor1 addresses at https://dashboard.qorechain.io/faucet
npm run setup -- register         # ML-DSA-87 registration (first tx of each account)
npm run setup -- window-deploy    # short UNSCOPED window (3 txs): scoped windows refuse contract creation
npm run build:contracts && npm run deploy
npm run setup -- close-attacker   # close the deploy window right away
npm run setup -- window-attacker  # SCOPED relayer window: allowedTargets = contracts in deployments/testnet.json
npm run demo:check && npm run demo:pq && npm run demo:scoped
npm run demo:attack && npm run demo:exhausted && npm run demo:gated
npm run setup -- window-victim && npm run demo:race && npm run demo:legit && npm run setup -- close-victim   # victim window is scoped too
```

## Deploy the audited token with existing test accounts

Use the funded Diana demo accounts and keep the owner's window closed. The window setup commands below assume the attacker account is also the deployer and relayer (`DEPLOYER_PK` is unset). The existing receipt in the README records the earlier deployment.

```bash
npm run build:contracts
npm run setup -- window-deploy
npm run deploy -- PQPermitToken
npm run setup -- close-attacker
npm run setup -- window-attacker
npm run demo:pq
npm run demo:check
```

Close the deploy window with `npm run setup -- close-attacker` even if the deploy fails. On success, verify the new deployment and permit receipts in `deployments/testnet.json` before updating the README and project-page address. Run `npm run setup -- close-attacker` when the relayer is no longer needed.

Everything below is the equivalent manual CLI path, kept as a fallback.

---

# CLI path (fallback)

All commands are from docs.qorechain.io (`/developer-guide/evm-window-reference`, `/getting-started/first-transaction`). Testnet = `qorechain-diana`, EVM chainId 9800. **Test keys only.**

```bash
export QNODE=https://rpc-testnet.qore.host:443
export QCHAIN=qorechain-diana
```

`qorechaind` must be the **release binary** from https://download.qore.host (the source build can't run `pqc gen-key`/`cosign`).

## 1. Create the two accounts (V = victim, A = attacker)

```bash
qorechaind keys add victim      # SAVE the mnemonic
qorechaind keys add attacker    # SAVE the mnemonic
qorechaind keys show victim -a  # qor1...
```

Derive each EVM key from its mnemonic and **check the qor1 matches**:

```bash
npx tsx demo/keys.ts "<victim mnemonic>"
npx tsx demo/keys.ts "<attacker mnemonic>"
```

If the qor1 addresses don't match, the CLI key isn't coin-60 (eth_secp256k1). Stop and ping A. The EVM window only works with coin-60 keys.

Put the privkeys in `.env` (copy `.env.example`). **Never commit `.env`.**

## 2. Fund both (faucet)

https://dashboard.qorechain.io/faucet: paste the **qor1** address (the form rejects 0x). 100 QOR per claim, 1 claim per 24h per account. If you need a third account, use the deployer = attacker (default).

## 3. Register ML-DSA-87 for BOTH accounts (must be each account's FIRST tx)

```bash
qorechaind tx pqc gen-key victim-mldsa          # prints public key hex
qorechaind tx pqc register-key-v2 dilithium5 <PUBKEY_HEX> hybrid \
  --from victim --pqc-key victim-mldsa --chain-id $QCHAIN --node $QNODE --gas 600000 --fees 90000uqor
qorechaind query pqc account <victim qor1> --node $QNODE

# same for attacker:
qorechaind tx pqc gen-key attacker-mldsa
qorechaind tx pqc register-key-v2 dilithium5 <PUBKEY_HEX> hybrid \
  --from attacker --pqc-key attacker-mldsa --chain-id $QCHAIN --node $QNODE --gas 600000 --fees 90000uqor
```

Verify with `npm run demo:check`: both should show `PQ key: REGISTERED alg=… pubkey=2592B`.

## 4. Open an EVM window for the ATTACKER (deploys + attack txs come from A)

```bash
qorechaind tx pqc open-evm-window 7200 50 100qor --from attacker --chain-id $QCHAIN --node $QNODE \
  --gas 400000 --fees 80000uqor --generate-only > window-a.json
qorechaind tx pqc cosign window-a.json --from attacker --pqc-key attacker-mldsa --chain-id $QCHAIN --node $QNODE
curl -s https://api-testnet.qore.host/qorechain/pqc/v1/evm_window/<attacker qor1>
```

(`cosign` signs with ML-DSA and broadcasts. 7200 blocks, 50 txs, 100 QOR max value.)

## 5. Deploy + attack (V's window must be CLOSED / never opened)

```bash
npm run build:contracts
npm run deploy        # writes deployments/testnet.json
npm run demo:check
npm run demo:attack   # with the victim window closed, both steps should be blocked
npm run demo:gated    # reverts NoPQConsent
```

## 6. Legit flow: open a SHORT window for the VICTIM

```bash
qorechaind tx pqc open-evm-window 600 3 1qor --from victim --chain-id $QCHAIN --node $QNODE \
  --gas 400000 --fees 80000uqor --generate-only > window-v.json
qorechaind tx pqc cosign window-v.json --from victim --pqc-key victim-mldsa --chain-id $QCHAIN --node $QNODE
npm run demo:legit
# then close it again:
qorechaind tx pqc close-evm-window --from victim --chain-id $QCHAIN --node $QNODE --gas 400000 --fees 40000uqor --generate-only > close.json
qorechaind tx pqc cosign close.json --from victim --pqc-key victim-mldsa --chain-id $QCHAIN --node $QNODE
```

## 7. Gasless PQ permit (no window needed for V)

Point `.env` at V's ML-DSA key file from step 3 (`VICTIM_PQ_SK_FILE=~/.qorechaind/pqc/victim-mldsa.dilithium`), then:

```bash
npm run demo:pq
```

The script checks the local key against V's on-chain pubkey. If loading fails, confirm that the configured file belongs to the registered test account. Share only the error message and public account address when troubleshooting.

Save the window open/close Cosmos tx hashes too (they go in the README as "the PQ-signed tx").

## Errors you may see
- `no open EVM authorisation window` (pqc code 26): the sender has no window. Expected for V in step 5.
- `EVM authorisation window exhausted` (code 27): open a new window.
- Over JSON-RPC there's no codespace, so match on the text.
