import type { Command } from "commander";
import { collectTaskHandlerCatalog } from "../board/store/index.js";
import { addWorkspaceOption, workspaceHomeOpts } from "../workspace/cli-helpers.js";
import { resolveBotsPaths } from "../workspace/paths.js";

export function registerTaskCommands(program: Command): void {
  const task = program.command("task").description("Inspect and manage task handlers and tasks");

  addWorkspaceOption(task.command("handlers")
    .description("List live taskHandler declarations across registered workspaces")
    .option("--json", "Output JSON", false))
    .action((opts: { home?: string; global?: boolean; json?: boolean }) => {
      const paths = resolveBotsPaths(workspaceHomeOpts(opts));
      const catalog = collectTaskHandlerCatalog(paths.home, { strict: true });
      if (opts.json) {
        console.log(JSON.stringify(catalog, null, 2));
        return;
      }
      if (catalog.handlers.length === 0) {
        console.log("No task handlers declared in registered workspaces.");
        return;
      }
      console.log(`default workspace: ${catalog.defaultWorkspace}`);
      for (const handler of catalog.handlers) {
        const capabilities = handler.capabilities.join(", ") || "-";
        console.log(`${handler.name}  ${handler.session}  [${capabilities}]  ${handler.workspace}`);
      }
    });
}
