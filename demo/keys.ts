/**
 * Derive the EVM (coin 60, m/44'/60'/0'/0/0) key from a mnemonic made by `qorechaind keys add`,
 * and print 0x + qor1 forms so you can check they match what qorechaind shows.
 * usage: npx tsx demo/keys.ts "<mnemonic words>"     (prints a private key: test keys only!)
 */
import { mnemonicToAccount } from "viem/accounts";
import { toHex } from "viem";
import { bech32 } from "bech32";

const m = process.argv.slice(2).join(" ").trim();
if (!m) { console.error('usage: npx tsx demo/keys.ts "<mnemonic>"'); process.exit(1); }
const acct = mnemonicToAccount(m);
const pk = toHex(acct.getHdKey().privateKey!);
const qor1 = bech32.encode("qor", bech32.toWords(Buffer.from(acct.address.slice(2), "hex")));
console.log(`0x address : ${acct.address}\nqor1       : ${qor1}\nprivkey    : ${pk}`);
console.log("\nIf qor1 != `qorechaind keys show <name> -a`, the CLI key is not coin-60; tell Person A.");
