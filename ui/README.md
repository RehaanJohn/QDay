# QoreGap console

The QoreGap UI is a single full-screen terminal. The pitch, its wire diagrams and the live testnet demo are all commands you can type, or click in the dock at the bottom.

```bash
npm install
npm run dev        # http://localhost:5173
```

`npm run dev` restarts the server when `server.ts` or `index.html` changes. `app.js` and `style.css` are read from disk on every request, so a browser refresh picks them up. Set `UI_PORT` to use another port.

## Commands

| Command | What it does | Touches the chain |
|---|---|---|
| `pitch` | The ten-slide pitch. Enter = next, `b` = back, a number jumps, `q` quits | no |
| `present` | The pitch in full screen, one slide per screen | no |
| `demo` | Owner, relayer and token, read live: ML-DSA key status via `0x…0a02`, EVM windows, balance, allowance, nonce | read |
| `permit <amount>` | The owner signs a permit with ML-DSA-87, the relayer submits `permitPQ`. Prints the steps, the tx link and the allowance before and after | **writes a tx** |
| `attack all` | Runs `classical`, `gated` and `forged`, each simulated against the deployed contracts. Each prints BLOCKED and its revert reason. `attack <name>` runs one | simulate only |
| `sig` | Decodes the recorded `permitPQ` tx and prints its real 4,627-byte ML-DSA-87 signature next to a 65-byte ECDSA one | read |
| `evidence` | Every contract address and tx hash from `deployments/testnet.json`, linked to the explorer | read |
| `slide <n>`, `clear`, `help` | | no |

**Shortcuts.** With an empty prompt, keys `1`–`6` and `?` run the dock commands. ↑ and ↓ walk the command history, Tab completes a command name, and ← and → move between slides during the pitch.

Aliases: `deck` = `pitch`, `state` = `demo`, `txs` = `evidence`, `ls` = `help`.

## The slides

The slides are, in order:

1. Cover
2. Problem
3. The v3.2.8 gate
4. The cost
5. Solution
6. Attacks
7. Proof
8. Adopt
9. Built on
10. Limits and next

The diagrams are box-drawing text built in code (`box`, `hcat`, `seq` and `table` in `app.js`), so they always line up. Each one is plain text, which you can copy.

- **Problem:** the attack path, splitting into "before v3.2.8" and "since v3.2.8".
- **Cost:** a sequence diagram of owner, QoreChain, relayer and token, showing the gas-paying window step.
- **Solution:** a sequence diagram of owner, relayer, `permitPQ`, `0x…0a02` and `0x…0a01`.

## Keys and safety

- `server.ts` binds to **127.0.0.1 only**. It reads the test keys from the repo's `.env`: `VICTIM_PK`, `ATTACKER_PK`, `VICTIM_PQC_SECRET` and `ATTACKER_PQC_SECRET`. Use test keys only.
- Without `.env` the console is **read-only**. The status bar shows `○ read-only`, `permit` is refused, and the attacks and reads still work.
- `permit` needs the relayer's EVM window to be open. The top bar shows it, for example `relayer window open, 29 txs left, scoped to 4 contracts`. If it has expired, reopen it:
  ```bash
  npm run setup -- window-attacker
  ```
- The static handler serves only files inside `ui/`, never `.ts` files, and guards against path traversal.

## API

`app.js` calls these endpoints, all served by `server.ts`. The endpoints that write return `{ ok | blocked, reason, steps[], hash? }`.

| Endpoint | Returns |
|---|---|
| `GET /api/state` | Addresses, `vKey`/`rKey`, `allowance`, `nonce`, `vBal`, `vWin`/`rWin`, `block`, `contracts`, `txs`, `hasKeys`, `explorer` |
| `GET /api/signatures` | `{ mldsa: {tx, hex}, ecdsa: {tx, hex} }`, decoded from the recorded txs and cached |
| `POST /api/pq-permit {value}` | A real `permitPQ` tx through the relayer |
| `POST /api/classical {token}` | Simulates a classical permit on `VulnerableToken` or `PQPermitToken` |
| `POST /api/forged` | Simulates `permitPQ` with a signature from another ML-DSA key |

## Files

```
ui/
  index.html    the shell: status bar, scrollback, prompt, command dock
  app.js        the commands, the slides and diagrams, and the API calls
  style.css     palette and layout (JetBrains Mono)
  server.ts     static files and the /api endpoints
  favicon.svg   tab icon
  share.png     social preview (the project cover)
```

**Palette:**

| Name | Hex |
|---|---|
| void | `#15121d` |
| raised | `#1b1725` |
| line | `#2f2940` |
| frost | `#ebeef4` |
| mist | `#a19db3` |
| gilt (prompt, highlights) | `#d4af5a` |
| lattice (success, links) | `#8fb3ff` |
| fault (failures) | `#f0605d` |

The PQC precompiles exist only on the diana testnet (EVM chain 9800), so the demo doesn't work on mainnet.
