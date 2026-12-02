/** Deploy VulnerableToken + GatedToken, minting 1000 tokens of each to the victim. Needs `forge build` first. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEther, type Hex, type Abi } from "viem";
import { pub, wallet, deployer, victim, attacker, loadDeployments, saveDeployments, step, txLine, RPC, CHAIN_ID, c } from "./lib.ts";

const artifact = (n: string) => {
  const j = JSON.parse(readFileSync(resolve(import.meta.dirname, `../contracts/out/${n}.sol/${n}.json`), "utf8"));
  return { abi: j.abi as Abi, bytecode: j.bytecode.object as Hex };
};

const d = loadDeployments();
d.rpc = RPC; d.chainId = CHAIN_ID;
d.accounts = { victim: victim().address, attacker: attacker().address, deployer: deployer().address };
const w = wallet(deployer());
console.log(c.bold(`deployer ${deployer().address}  balance ${await pub.getBalance({ address: deployer().address })}`));

const only = process.argv.slice(2);
for (const name of only.length ? only : ["VulnerableToken", "GatedToken", "PQPermitToken"]) {
  step(`deploy ${name}(holder=victim, supply=1000e18)`);
  const { abi, bytecode } = artifact(name);
  const hash = await w.deployContract({ abi, bytecode, args: [victim().address, parseEther("1000")] });
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success" || !rc.contractAddress) throw new Error(`${name} deploy failed`);
  txLine("tx", hash);
  console.log(`  address: ${c.green(rc.contractAddress)}`);
  d.contracts[name] = rc.contractAddress;
  d.txs[`deploy${name}`] = hash;
  saveDeployments(d);
}
