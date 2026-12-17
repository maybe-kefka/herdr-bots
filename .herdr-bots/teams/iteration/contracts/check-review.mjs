#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

// 仅核对 Git 元数据和审查回执，主控另行核实证据及终端身份。
function check(args) {
  if (args.length !== 6 || args.some(arg => !arg.trim())) {
    throw new Error("Usage: check-review.mjs <worktree> <branch> <base> <head> <scratch> <implementer-id>");
  }
  const [worktree, branch, base, head, scratch, implementer] = args;
  const git = (...params) => execFileSync("git", ["--no-optional-locks", "-C", worktree, ...params], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  if (realpathSync(git("rev-parse", "--show-toplevel")) !== realpathSync(worktree) ||
      git("rev-parse", "--absolute-git-dir") === git("rev-parse", "--path-format=absolute", "--git-common-dir")) {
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
  for (const [axis, file] of [["Standards", "review-std.md"], ["Spec", "review-spec.md"]]) {
    const lines = readFileSync(join(scratch, file), "utf8").split(/\r?\n/);
    const id = /^reviewer: (\S+)$/.exec(lines[1])?.[1];
    if (lines[0] !== `axis: ${axis}` || !id || lines[2] !== `base: ${base}` || lines[3] !== `head: ${head}` ||
        lines[4] !== "verdict: pass" || !lines.slice(5).join("\n").trim()) {
      throw new Error(`${file}: expected ${axis} pass with evidence for ${base}..${head}`);
    }
    if (participants.has(id)) throw new Error(`Expected independent reviewer IDs, got ${id} twice`);
    participants.add(id);
  }
  console.log(`Verified ${branch} ${base}..${head} and two independent review receipts`);
}

try {
  check(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
