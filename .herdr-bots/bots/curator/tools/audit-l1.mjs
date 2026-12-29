/// <reference path="../../../runtime/types/tool.d.ts" />
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { requireWorkspaceReader } from "../memory-access.mjs";

const CLI_TIMEOUT_MS = 5000;
const SOFT_RATIO = 0.8;
const HARD_LIMITS = { bot: 3500, repo: 4000, team: 2000, role: 2000 };

function directories(home, dir) {
  const root = join(home, dir);
  if (!lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => dir + "/" + entry.name)
    .sort();
}

function* subjects(home) {
  if (lstatSync(join(home, ".herdr-bots")).isSymbolicLink()) throw new Error("Linked audit source rejected.");
  const under = name => directories(home, ".herdr-bots/" + name);
  for (const dir of [...under("bots"), ...under("bots.local")]) yield { subject: "bot", dir };
  for (const dir of under("repos")) yield { subject: "repo", dir };
  for (const dir of [...under("teams"), ...under("teams.local")]) {
    yield { subject: "team", dir };
    for (const role of directories(home, dir + "/roles")) yield { subject: "role", dir: role };
  }
}

function measure(subject, bytes) {
  const hardLimit = HARD_LIMITS[subject];
  const softLimit = Math.ceil(hardLimit * SOFT_RATIO);
  const budget = bytes > hardLimit ? "over" : bytes >= softLimit ? "warning" : "ok";
  return { bytes, softLimit, hardLimit, budget };
}

function cli(...args) {
  // Ask the same packaged CLI that launched this tool, independent of PATH.
  if (process.argv[2] !== "tools") throw new Error("Run audit-l1 via bots tools run.");
  return execFileSync(process.execPath, [process.argv[1], ...args], {
    encoding: "utf8", timeout: CLI_TIMEOUT_MS, stdio: ["ignore", "pipe", "pipe"],
  });
}

function cliCommands() {
  const help = cli("--help");
  const commands = new Set();
  for (const [, names] of help.matchAll(/^  ([a-z][a-z0-9_|-]*)\s/gm)) {
    for (const name of names.split("|")) commands.add(name);
  }
  if (!commands.size) throw new Error("Cannot read commands from bots --help.");
  return commands;
}

// A registration name can represent multiple checkouts. Only use forward CLI
// resolutions from the invocation context and operator-supplied directories.
function registeredRoots({ home, cwd }, repoRoots) {
  const roots = new Map();
  const candidates = new Set(repoRoots);
  if (cwd !== home) candidates.add(cwd);
  for (const target of candidates) {
    if (!isAbsolute(target)) throw new Error("Expected absolute directories in repoRoots.");
    const option = target === cwd && !repoRoots.includes(target) ? "--cwd" : "--repo";
    let context;
    try {
      context = JSON.parse(cli("repo", "path", option, target, "--home", home, "--json"));
    } catch {
      // The CLI skips implicit targets inside the workspace.
      continue;
    }
    const { exists, dir, repoRoot } = context;
    if (!exists || !lstatSync(repoRoot, { throwIfNoEntry: false })?.isDirectory()) continue;
    const conflict = roots.has(dir) && roots.get(dir) !== repoRoot;
    roots.set(dir, conflict ? null : repoRoot);
  }
  return roots;
}

function repoPath(code) {
  const path = code.trim().replaceAll("\\", "/").replace(/(?::\d+(?::\d+)?|#L\d+(?:-L\d+)?)$/, "");
  // Treat only literal relative paths as references. Shell arguments can contain secrets.
  if (!/^[\p{L}\p{N}_.-][\p{L}\p{N}_./+-]*$/u.test(path) || path.split("/").includes("..")) return null;
  if (path.includes("/")) return path;
  return /^[\w.-]+\.(?:md|jsonc?|[cm]?[jt]sx?|sh|py|css|html|ya?ml|toml|txt)$/i.test(path) ? path : null;
}

function checkReferences(text, commands, root) {
  const findings = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    for (const [, code] of line.matchAll(/`([^`]+)`/g)) {
      const reference = repoPath(code);
      if (!reference || (root && existsSync(join(root, reference)))) continue;
      findings.push({ line: index + 1, kind: root ? "missing-path" : "unverified-path", reference });
    }
    for (const [, name] of line.matchAll(/(?<![\w.-])bots[ \t]+([\w-]+)/g)) {
      if (name.startsWith("-") || commands.has(name)) continue;
      findings.push({ line: index + 1, kind: "unknown-command", reference: "bots " + name });
    }
  }
  return findings;
}

export default (s) => ({
  name: "audit-l1",
  description: "Audit workspace AGENTS.local.md files for byte limits, missing paths and unknown bots commands.",
  mode: "ro",
  inputSchema: s.object({
    repoRoots: s.array(s.string()).optional([]).describe("Absolute target directories to verify alongside the external cwd."),
  }, { additionalProperties: false }),
  run({ repoRoots }, ctx) {
    requireWorkspaceReader();
    const { home } = ctx;
    let roots;
    const commands = cliCommands();
    const files = [];
    for (const { subject, dir } of subjects(home)) {
      const path = dir + "/AGENTS.local.md";
      const file = join(home, path);
      const stat = lstatSync(file, { throwIfNoEntry: false });
      if (!stat?.isFile()) continue;
      if (stat.nlink !== 1) throw new Error(`Linked audit source rejected: ${path}`);
      const content = readFileSync(file);
      if (subject === "repo") roots ??= registeredRoots(ctx, repoRoots);
      const root = subject === "repo" ? roots.get(join(home, dir)) : home;
      const findings = checkReferences(content.toString("utf8"), commands, root);
      files.push({ subject, path, ...measure(subject, content.length), findings });
    }
    return { files };
  },
});
