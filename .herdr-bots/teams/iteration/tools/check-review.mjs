/// <reference path="../../../runtime/types/tool.d.ts" />
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

function gitAt(worktree) {
  // Each worktree must resolve its own index, even when called from a Git hook.
  const env = { ...process.env, GIT_INDEX_FILE: undefined };
  return (...params) => execFileSync("git", ["--no-optional-locks", "-C", worktree, ...params], {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trimEnd();
}

function verifyIndex(git, base, tree) {
  if (git("rev-parse", "HEAD") !== base) throw new Error("HEAD changed since review");
  // Porcelain v1 uses the second column for unstaged changes, including '?' for untracked files.
  const status = git("status", "--porcelain=v1", "--untracked-files=normal", "--ignore-submodules=none");
  if (status.split("\n").some(line => line && line[1] !== " ")) {
    throw new Error("Worktree has unstaged or untracked changes");
  }
  if (git("diff-index", "--cached", "--ignore-submodules=none", "--name-only", "-z", tree, "--")) {
    throw new Error("Index differs from reviewed tree");
  }
}

export default (s) => ({
  name: "check-review",
  description: "Verify a linked integration worktree and two independent review receipts for a commit or staged tree",
  mode: "ro",
  inputSchema: s.object({
    worktree: s.string().describe("Absolute path to the linked integration worktree"),
    branch: s.string().describe("Expected integration branch name"),
    base: s.string().describe("Full commit SHA of the decision baseline"),
    head: s.string().optional().describe("Full reviewed commit ID (mutually exclusive with tree)"),
    tree: s.string().optional().describe("Full staged tree ID matching line 4 of both receipts (tree: <ID>)"),
    mainWorktree: s.string().optional().describe("Absolute path to the main worktree to check against the same staged tree"),
    scratch: s.string().describe("Absolute path to the round scratch directory containing review-std.md and review-spec.md"),
    implementer: s.string().describe("HC terminal ID of the implementer/developer (must differ from both reviewers)"),
  }),
  run(input) {
    const worktree = String(input.worktree ?? "").trim();
    const branch = String(input.branch ?? "").trim();
    const base = String(input.base ?? "").trim();
    const head = String(input.head ?? "").trim();
    const tree = String(input.tree ?? "").trim();
    const scratch = String(input.scratch ?? "").trim();
    const implementer = String(input.implementer ?? "").trim();
    if (!worktree || !branch || !base || !scratch || !implementer) {
      throw new Error("All fields (worktree, branch, base, scratch, implementer) must be non-empty.");
    }
    if ((input.head === undefined) === (input.tree === undefined) || !(head || tree)) {
      throw new Error("Expected exactly one of head or tree");
    }
    const mainWorktree = String(input.mainWorktree ?? "").trim();
    if (input.mainWorktree !== undefined && (!tree || !mainWorktree)) {
      throw new Error("mainWorktree requires tree and a non-empty path");
    }
    const git = gitAt(worktree);
    const commonDir = realpathSync(git("rev-parse", "--path-format=absolute", "--git-common-dir"));
    if (
      realpathSync(git("rev-parse", "--show-toplevel")) !== realpathSync(worktree) ||
      realpathSync(git("rev-parse", "--absolute-git-dir")) === commonDir
    ) {
      throw new Error("Expected a linked worktree root");
    }
    if (git("branch", "--show-current") !== branch) throw new Error("Wrong iteration branch");
    const version = head || tree;
    for (const [sha, type] of [[base, "commit"], [version, head ? "commit" : "tree"]]) {
      if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha) || git("rev-parse", "--verify", `${sha}^{${type}}`) !== sha) {
        throw new Error(`Expected a full ${type} ID`);
      }
    }
    const baseTree = git("rev-parse", `${base}^{tree}`);
    if (head) {
      if (git("rev-parse", "HEAD") !== head) throw new Error("HEAD changed since review");
      if (base === head || git("merge-base", base, head) !== base) throw new Error("Invalid iteration ancestry");
      if (baseTree === git("rev-parse", `${head}^{tree}`)) throw new Error("Empty change");
      if (git("status", "--porcelain", "--untracked-files=normal")) throw new Error("Worktree is dirty");
    } else {
      if (baseTree === tree) throw new Error("Empty change");
      verifyIndex(git, base, tree);
      if (mainWorktree) {
        const main = gitAt(mainWorktree);
        // Git lists the main worktree first.
        const first = git("worktree", "list", "--porcelain", "-z").split("\0", 1)[0];
        if (
          realpathSync(first.slice("worktree ".length)) !== realpathSync(mainWorktree) ||
          realpathSync(main("rev-parse", "--absolute-git-dir")) !== commonDir
        ) {
          throw new Error("Expected the main worktree root of the same repository");
        }
        verifyIndex(main, base, tree);
      }
    }

    const versionLine = head ? `head: ${head}` : `tree: ${tree}`;
    const participants = new Set([implementer]);
    const reviewers = {};
    for (const [axis, file] of [["Standards", "review-std.md"], ["Spec", "review-spec.md"]]) {
      const lines = readFileSync(join(scratch, file), "utf8").split(/\r?\n/);
      const id = /^reviewer: (\S+)$/.exec(lines[1])?.[1];
      if (
        lines[0] !== `axis: ${axis}` || !id || lines[2] !== `base: ${base}` || lines[3] !== versionLine ||
        lines[4] !== "verdict: pass" || !lines.slice(5).join("\n").trim()
      ) {
        throw new Error(`${file}: expected ${axis} pass with evidence for ${base}..${version}`);
      }
      if (participants.has(id)) throw new Error(`Expected independent reviewer IDs, got ${id} twice`);
      participants.add(id);
      reviewers[axis] = id;
    }
    return {
      ok: true,
      branch,
      base,
      ...(head ? { head } : { tree }),
      reviewers,
      summary: `Verified ${branch} ${base}..${version} and two independent review receipts`,
    };
  },
});
