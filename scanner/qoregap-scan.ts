#!/usr/bin/env -S npx tsx
/**
 * qoregap-scan: heuristic scanner for signature-based authorisation paths in Solidity.
 *
 * On a chain that enforces post-quantum keys at the ACCOUNT layer (QoreChain), any
 * contract that authenticates with an ECDSA signature verified *inside* the EVM
 * (ecrecover, ERC-2612 permit, EIP-712 orders, ERC-1271) can still be driven by an
 * attacker who holds only the classical key. This tool lists those paths as candidates.
 *
 * HEURISTIC: regex + brace matching, not a parser. It finds candidates. A human has to
 * triage them. It is NOT sound or complete.
 *
 * usage: npx tsx scanner/qoregap-scan.ts [paths...] [--json] [--no-color]
 * exit code 1 if any unmitigated Critical/High finding.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

type Severity = "Critical" | "High" | "Medium";
interface Finding {
  file: string;
  line: number;
  contract: string | null;
  fn: string | null;
  pattern: string;
  severity: Severity;
  mitigated: boolean;
  code: string;
}

const PATTERNS: { re: RegExp; name: string; severity: Severity }[] = [
  { re: /\becrecover\s*\(/, name: "ecrecover", severity: "Critical" },
  { re: /\bECDSA\s*\.\s*(try)?[Rr]ecover\b|\.(try)?recover\s*\(/, name: "ECDSA.recover", severity: "Critical" },
  { re: /\bERC20Permit\b|\bfunction\s+permit\s*\(|\.permit\s*\(/, name: "permit / ERC20Permit", severity: "High" },
  { re: /\bisValidSignature(Now)?\b|\bSignatureChecker\b/, name: "ERC-1271 / SignatureChecker", severity: "High" },
  { re: /\bEIP712\b|\b_hashTypedDataV4\b/, name: "EIP-712 typed data", severity: "Medium" },
];
const MITIGATION = /\b(_consumeConsent|PQGatedPermit|PQConsent|PQSignedPermit|pqcVerify)\b/;
const SKIP_DIRS = new Set(["node_modules", "lib", "out", "cache", ".git", "broadcast", ".next"]);

/** Replace comments and string contents with spaces, keeping offsets/line numbers stable. */
function stripNoise(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"/g, (m) =>
    m.startsWith('"') ? '"' + " ".repeat(m.length - 2) + '"' : m.replace(/[^\n]/g, " "),
  );
}

interface Block { kind: "contract" | "function"; name: string; header: string; start: number; end: number }

/** Find contract/library/interface and function/modifier/constructor blocks by brace matching. */
function blocks(code: string): Block[] {
  const out: Block[] = [];
  const re = /\b(abstract\s+contract|contract|library|interface)\s+(\w+)[^{;]*\{|\b(function\s+(\w+)|constructor|modifier\s+(\w+)|fallback|receive)\s*\([^{;]*\{/g;
  for (let m; (m = re.exec(code)); ) {
    const open = m.index + m[0].length - 1;
    let depth = 0, i = open;
    for (; i < code.length; i++) {
      if (code[i] === "{") depth++;
      else if (code[i] === "}" && --depth === 0) break;
    }
    const isContract = !!m[1];
    out.push({
      kind: isContract ? "contract" : "function",
      name: m[2] ?? m[4] ?? m[5] ?? m[3].split(/\s/)[0],
      header: m[0],
      start: m.index,
      end: i,
    });
  }
  return out;
}

function scanFile(path: string, root: string): Finding[] {
  const raw = readFileSync(path, "utf8");
  const code = stripNoise(raw);
  const rawLines = raw.split("\n");
  const bl = blocks(code);
  const findings: Finding[] = [];
  let offset = 0;
  code.split("\n").forEach((line, idx) => {
    const lineStart = offset;
    offset += line.length + 1;
    if (/^\s*(import|pragma)\b/.test(line)) return;
    for (const p of PATTERNS) {
      if (!p.re.test(line)) continue;
      const at = (b: Block) => b.start <= lineStart + line.search(/\S/) && lineStart <= b.end;
      const contract = bl.filter((b) => b.kind === "contract" && at(b)).pop() ?? null;
      const fn = bl.filter((b) => b.kind === "function" && at(b)).pop() ?? null;
      if (contract && /^\s*interface\b/.test(contract.header)) continue; // declarations only
      const fnBody = fn ? code.slice(fn.start, fn.end) : "";
      const mitigated = MITIGATION.test(fnBody) || (!!contract && MITIGATION.test(contract.header));
      findings.push({
        file: relative(root, path),
        line: idx + 1,
        contract: contract?.name ?? null,
        fn: fn?.name ?? null,
        pattern: p.name,
        severity: p.severity,
        mitigated,
        code: rawLines[idx].trim().slice(0, 90),
      });
      break; // one finding per line, most severe first
    }
  });
  return findings;
}

function walk(p: string, acc: string[] = []): string[] {
  const st = statSync(p);
  if (st.isFile()) { if (p.endsWith(".sol")) acc.push(p); return acc; }
  for (const e of readdirSync(p)) if (!SKIP_DIRS.has(e)) walk(join(p, e), acc);
  return acc;
}

// ---- CLI ----
const args = process.argv.slice(2);
const json = args.includes("--json");
const color = !args.includes("--no-color") && process.stdout.isTTY && !json;
const targets = args.filter((a) => !a.startsWith("--"));
if (targets.length === 0) targets.push(".");
const root = process.cwd();
const findings = targets.flatMap((t) => walk(t)).flatMap((f) => scanFile(f, root));
const blocking = findings.filter((f) => !f.mitigated && f.severity !== "Medium");

if (json) {
  console.log(JSON.stringify({ findings, summary: { total: findings.length, unmitigatedBlocking: blocking.length } }, null, 2));
} else {
  const c = (code: string, s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  const sevColor = { Critical: "1;31", High: "31", Medium: "33" } as const;
  console.log(c("1", "\nqoregap-scan: in-contract signature-auth paths (need a live PQ window on QoreChain; Q-Day exposed elsewhere)\n"));
  if (!findings.length) console.log("  no candidates found");
  const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));
  console.log(c("2", `  ${pad("LOCATION", 44)} ${pad("CONTRACT.FN", 30)} ${pad("PATTERN", 28)} ${pad("SEVERITY", 9)} STATUS`));
  for (const f of findings) {
    const loc = pad(`${f.file}:${f.line}`, 44);
    const where = pad(`${f.contract ?? "-"}.${f.fn ?? "-"}`, 30);
    const sev = c(f.mitigated ? "2" : sevColor[f.severity], pad(f.severity, 9));
    const status = f.mitigated ? c("32", "MITIGATED (PQ-gated)") : c(sevColor[f.severity], "EXPOSED");
    console.log(`  ${loc} ${where} ${pad(f.pattern, 28)} ${sev} ${status}`);
  }
  console.log(
    `\n  ${findings.length} candidate(s), ${c(blocking.length ? "1;31" : "32", `${blocking.length} unmitigated Critical/High`)}` +
      c("2", "\n  heuristic: candidates only, human triage required. Not sound, not complete.\n"),
  );
}
process.exit(blocking.length ? 1 : 0);
