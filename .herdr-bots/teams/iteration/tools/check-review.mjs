/// <reference path="../../../runtime/types/tool.d.ts" />
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

export default (s) => ({
  name: "check-review",
  description: "Verify iteration linked worktree metadata, clean git state and two independent same-SHA review receipts",
  mode: "ro",
  inputSchema: s.object({
    worktree: s.string().describe("Absolute path to the linked integration worktree"),
    branch: s.string().describe("Expected integration branch name"),
    base: s.string().describe("Full commit SHA of the decision baseline"),
    head: s.string().describe("Full commit SHA of the reviewed candidate HEAD"),
    scratch: s.string().describe("Absolute path to the round scratch directory containing review-std.md and review-spec.md"),
    implementer: s.string().describe("HC terminal ID of the implementer/developer (must differ from both reviewers)"),
  }),
  run(input) {
    const worktree = String(input.worktree ?? "").trim();
    const branch = String(input.branch ?? "").trim();
    const base = String(input.base ?? "").trim();
    const head = String(input.head ?? "").trim();
    const scratch = String(input.scratch ?? "").trim();
    const implementer = String(input.implementer ?? "").trim();
    if (!worktree || !branch || !base || !head || !scratch || !implementer) {
      throw new Error("All fields (worktree, branch, base, head, scratch, implementer) must be non-empty.");
    }
    const git = (...params) => execFileSync("git", ["--no-optional-locks", "-C", worktree, ...params], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    if (
      realpathSync(git("rev-parse", "--show-toplevel")) !== realpathSync(worktree) ||
      git("rev-parse", "--absolute-git-dir") === git("rev-parse", "--path-format=absolute", "--git-common-dir")
    ) {
      throw new Error("Expected a linked worktree root");
    }
    if (git("branch", "--show-current") !== branch) throw new Error("Wrong iteration branch");
    for (const sha of [base, head]) {
      if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha) || git("rev-parse", "--verify", `${sha}^{commit}`) !== sha) {
        throw new Error("Expected a full commit ID");
      }
    }
    if (git("rev-parse", "HEAD") !== head) throw new Error("HEAD changed since review");
    if (base === head || git("merge-base", base, head) !== base) throw new Error("Invalid iteration ancestry");
    if (git("rev-parse", `${base}^{tree}`) === git("rev-parse", `${head}^{tree}`)) throw new Error("Empty change");
    if (git("status", "--porcelain", "--untracked-files=normal")) throw new Error("Worktree is dirty");

    const participants = new Set([implementer]);
    const reviewers = {};
    for (const [axis, file] of [["Standards", "review-std.md"], ["Spec", "review-spec.md"]]) {
      const lines = readFileSync(join(scratch, file), "utf8").split(/\r?\n/);
      const id = /^reviewer: (\S+)$/.exec(lines[1])?.[1];
      if (
        lines[0] !== `axis: ${axis}` || !id || lines[2] !== `base: ${base}` || lines[3] !== `head: ${head}` ||
        lines[4] !== "verdict: pass" || !lines.slice(5).join("\n").trim()
      ) {
        throw new Error(`${file}: expected ${axis} pass with evidence for ${base}..${head}`);
      }
      if (participants.has(id)) throw new Error(`Expected independent reviewer IDs, got ${id} twice`);
      participants.add(id);
      reviewers[axis] = id;
    }
    return {
      ok: true,
      branch,
      base,
      head,
      reviewers,
      summary: `Verified ${branch} ${base}..${head} and two independent review receipts`,
    };
  },
});
