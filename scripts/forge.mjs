import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const executable = process.platform === "win32" ? "forge.exe" : "forge";
const installed = join(homedir(), ".foundry", "bin", executable);
const forge = existsSync(installed) ? installed : executable;
const result = spawnSync(forge, process.argv.slice(2), {
  cwd: fileURLToPath(new URL("../contracts/", import.meta.url)),
  stdio: "inherit",
});

if (result.error?.code === "ENOENT") {
  console.error("Forge was not found. Install Foundry or add forge to your PATH.");
} else if (result.error) {
  console.error(result.error.message);
}

process.exitCode = result.status ?? 1;
