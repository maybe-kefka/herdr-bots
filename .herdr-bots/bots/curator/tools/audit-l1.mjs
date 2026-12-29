/// <reference path="../../../runtime/types/tool.d.ts" />
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const limits = {
  bot: { softLimit: 2800, hardLimit: 3500 },
  repo: { softLimit: 3200, hardLimit: 4000 },
  team: { softLimit: 1600, hardLimit: 2000 },
  role: { softLimit: 1600, hardLimit: 2000 },
};

function directories(home, dir) {
  const root = join(home, dir);
  if (!lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => dir + "/" + entry.name)
    .sort();
}

function* subjects(home) {
  const under = name => directories(home, ".herdr-bots/" + name);
  for (const dir of [...under("bots"), ...under("bots.local")]) yield { subject: "bot", dir };
  for (const dir of under("repos")) yield { subject: "repo", dir };
  for (const dir of [...under("teams"), ...under("teams.local")]) {
    yield { subject: "team", dir };
    for (const role of directories(home, dir + "/roles")) yield { subject: "role", dir: role };
  }
}

function measure(subject, bytes) {
  const { softLimit, hardLimit } = limits[subject];
  const budget = bytes > hardLimit ? "over" : bytes >= softLimit ? "warning" : "ok";
  return { bytes, softLimit, hardLimit, budget };
}

function cliCommands() {
  // Ask the same packaged CLI that launched this tool, independent of PATH.
  if (process.argv[2] !== "tools") throw new Error("Run audit-l1 via bots tools run.");
  const help = execFileSync(process.execPath, [process.argv[1], "--help"], {
    encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "pipe"],
  });
  const commands = new Set();
  for (const [, names] of help.matchAll(/^  ([a-z][a-z0-9_|-]*)\s/gm)) {
    for (const name of names.split("|")) commands.add(name);
  }
  if (!commands.size) throw new Error("Cannot read commands from bots --help.");
  return commands;
}

// Repo registrations encode the canonical checkout path in the directory name.
function registeredRoot(dir, home) {
  const encoded = basename(dir);
  if (!encoded.startsWith("--") || !encoded.endsWith("--")) return home;
  const parts = encoded.slice(2, -2).split("--");
  if (parts.some(part => !part || part === "." || part === "..")) return home;
  if (process.platform !== "win32") return join("/", ...parts);
  const [drive, ...rest] = parts;
  return /^[a-z]$/i.test(drive) ? join(drive + ":/", ...rest) : home;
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
      if (!reference || existsSync(join(root, reference))) continue;
      findings.push({ line: index + 1, kind: "missing-path", reference });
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
  inputSchema: s.object({}, { additionalProperties: false }),
  run(_input, { home }) {
    const commands = cliCommands();
    const files = [];
    for (const { subject, dir } of subjects(home)) {
      const path = dir + "/AGENTS.local.md";
      const file = join(home, path);
      if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
      const content = readFileSync(file);
      const root = subject === "repo" ? registeredRoot(dir, home) : home;
      const findings = checkReferences(content.toString("utf8"), commands, root);
      files.push({ subject, path, ...measure(subject, content.length), findings });
    }
    return { files };
  },
});
