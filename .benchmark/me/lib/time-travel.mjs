import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";

const COMMIT_RE = /^[0-9a-f]{40}$/;

function git(repoRoot, args, opts = {}) {
  return execFileSync("git", ["-C", repoRoot, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  });
}

export function gitCommitExists(repoRoot, commit) {
  if (!COMMIT_RE.test(commit || "")) return false;
  try {
    git(repoRoot, ["cat-file", "-e", `${commit}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

export function isSanitizedPath(relPath) {
  const rel = relPath.split(sep).join("/");
  if (!rel) return true;
  const segments = rel.split("/");
  if (segments.includes(".git") || segments.includes(".gitmodules")) return false;
  if (rel === ".benchmark" || rel.startsWith(".benchmark/")) return false;
  if (rel === ".scratch" || rel.startsWith(".scratch/")) return false;
  if (rel === ".herdr-bots/runtime" || rel.startsWith(".herdr-bots/runtime/")) return false;
  if (rel === ".herdr-bots/repos" || rel.startsWith(".herdr-bots/repos/")) return false;
  if (rel === ".herdr-bots/bots.local" || rel.startsWith(".herdr-bots/bots.local/")) return false;
  if (rel === ".herdr-bots/teams.local" || rel.startsWith(".herdr-bots/teams.local/")) return false;
  const name = basename(rel);
  if (name === "AGENTS.local.md" || /^memory.*\.md$/i.test(name)) return false;
  if (name.includes(".local.")) return false;
  if (rel.startsWith("node_modules/") || segments.includes("node_modules")) return false;
  return true;
}

function digestTree(root) {
  const hash = createHash("sha256");
  function visit(dir) {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      const rel = relative(root, full).split(sep).join("/");
      if (!isSanitizedPath(rel)) continue;
      const st = statSync(full);
      if (st.isDirectory()) visit(full);
      else if (st.isFile()) {
        hash.update(rel);
        hash.update("\0");
        hash.update(readFileSync(full));
        hash.update("\0");
      }
    }
  }
  visit(root);
  return hash.digest("hex");
}

export function createTimeTravelSnapshot(repoRoot, commit, { tmpRoot = tmpdir() } = {}) {
  const repo = resolve(repoRoot);
  if (!COMMIT_RE.test(commit || "")) throw new Error(`Invalid gitCommit: ${commit}`);
  if (!gitCommitExists(repo, commit)) throw new Error(`Unknown gitCommit: ${commit}`);
  const base = mkdtempSync(join(tmpRoot, "me-eval-"));
  const worktree = join(base, "checkout");
  const tree = join(base, "tree");
  const snapshot = { repoRoot: repo, commit, base, worktree, tree, cleaned: false };
  try {
    git(repo, ["worktree", "add", "--detach", worktree, commit]);
    cpSync(worktree, tree, {
      recursive: true,
      filter: src => {
        const rel = relative(worktree, src);
        return isSanitizedPath(rel);
      },
    });
    // Belt-and-suspenders check: the exposed tree must not contain hidden
    // future artifacts or git metadata even if the copy filter changes.
    for (const forbidden of [".git", ".benchmark", ".scratch", ".herdr-bots/runtime", ".herdr-bots/repos"]) {
      if (existsSync(join(tree, forbidden))) {
        throw new Error(`Sanitized time-travel tree still contains ${forbidden}`);
      }
    }
    snapshot.treeDigest = digestTree(tree);
    return snapshot;
  } catch (error) {
    cleanupTimeTravel(snapshot);
    throw error;
  }
}

export function cleanupTimeTravel(snapshot) {
  if (!snapshot || snapshot.cleaned) return;
  snapshot.cleaned = true;
  if (snapshot.worktree && existsSync(snapshot.worktree)) {
    try {
      git(snapshot.repoRoot, ["worktree", "remove", "--force", snapshot.worktree]);
    } catch {
      rmSync(snapshot.worktree, { recursive: true, force: true });
    }
  }
  if (snapshot.base && existsSync(snapshot.base)) rmSync(snapshot.base, { recursive: true, force: true });
  try {
    git(snapshot.repoRoot, ["worktree", "prune"]);
  } catch {
    // Nothing to prune.
  }
}

export function listWorktreePaths(repoRoot) {
  return git(resolve(repoRoot), ["worktree", "list", "--porcelain"])
    .split("\n")
    .filter(line => line.startsWith("worktree "))
    .map(line => line.slice("worktree ".length));
}
