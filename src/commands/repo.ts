import type { Command } from "commander";
import { listRepoDocs, readRepoDoc, resolveRepoContext, writeRepoDoc } from "../workspace/repo-docs.js";
import { readContentInput, workspaceHomeOpts } from "../workspace/cli-helpers.js";

export function registerRepoCommand(program: Command): void {
  const repo = program
    .command("repo")
    .description("Manage cross-session target repository memory (.herdr-bots/repos/)");

  repo
    .command("ls")
    .alias("list")
    .description("List stored target repository memories")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const items = listRepoDocs(workspaceHomeOpts(opts));
      if (opts.json) {
        console.log(JSON.stringify(items, null, 2));
        return;
      }
      if (items.length === 0) {
        console.log("No repo docs found in .herdr-bots/repos/.");
        return;
      }
      for (const item of items) {
        const parts = [item.hasAgents ? "AGENTS.md" : "no-AGENTS.md"];
        if (item.skills.length > 0) parts.push(`skills=[${item.skills.join(",")}]`);
        console.log(`${item.encoded}  ${parts.join("  ")}  ${item.dir}`);
      }
    });

  repo
    .command("path")
    .description("Resolve the .herdr-bots/repos/<repo-path>/ directory for a target repo or worktree")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--cwd <dir>", "Target working directory (defaults to current cwd)")
    .option("--repo <path>", "Explicit target repository path")
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const ctx = resolveRepoContext({
        cwd: opts.cwd ?? process.cwd(),
        repo: opts.repo ?? null,
        homeOpts: workspaceHomeOpts(opts),
      });
      if (!ctx) {
        throw new Error(
          "Could not resolve a target repository. Pass --repo <path> or run from inside a target repository."
        );
      }
      console.log(opts.json ? JSON.stringify(ctx, null, 2) : ctx.dir);
    });

  repo
    .command("read")
    .description("Read a file from .herdr-bots/repos/<repo-path>/")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--cwd <dir>", "Target working directory (defaults to current cwd)")
    .option("--repo <path>", "Explicit target repository path")
    .option("--file <relPath>", "Relative file path inside repo memory dir", "AGENTS.md")
    .action((opts) => {
      const result = readRepoDoc({
        cwd: opts.cwd ?? process.cwd(),
        repo: opts.repo ?? null,
        file: opts.file,
        homeOpts: workspaceHomeOpts(opts),
      });
      process.stdout.write(result.content);
      if (!result.content.endsWith("\n")) process.stdout.write("\n");
    });

  repo
    .command("write")
    .description("Write or append a file in .herdr-bots/repos/<repo-path>/")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--cwd <dir>", "Target working directory (defaults to current cwd)")
    .option("--repo <path>", "Explicit target repository path")
    .option("--file <relPath>", "Relative file path inside repo memory dir", "AGENTS.md")
    .option("--content <text>", "Content to write (otherwise read from stdin)")
    .option("--append", "Append instead of overwriting", false)
    .action((opts) => {
      const content = readContentInput(opts.content);
      const result = writeRepoDoc({
        cwd: opts.cwd ?? process.cwd(),
        repo: opts.repo ?? null,
        file: opts.file,
        content,
        append: Boolean(opts.append),
        homeOpts: workspaceHomeOpts(opts),
      });
      console.log(`${result.append ? "Appended" : "Wrote"} ${result.file}`);
    });
}
