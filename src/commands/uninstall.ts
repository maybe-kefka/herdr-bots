import type { Command } from "commander";
import { uninstallGlobal } from "../core/global-install.js";

export function registerUninstallCommand(program: Command): void {
  program
    .command("uninstall")
    .description("Uninstall user-level herdr-bots launchers and copied CLI assets")
    .option("-g, --global", "Uninstall the global user-level installation")
    .option("--bin-dir <dir>", "Launcher directory (defaults to $HERDR_BOTS_BIN_DIR or ~/.local/bin)")
    .option("--json", "Output JSON", false)
    .action((opts) => {
      if (!opts.global) {
        throw new Error("Pass -g or --global to uninstall the user-level herdr-bots installation.");
      }
      const result = uninstallGlobal({ binDir: opts.binDir });
      if (result.status === "blocked") {
        if (opts.json) console.log(JSON.stringify(result, null, 2));
        for (const note of result.notes) console.error(note);
        for (const path of result.protected) console.error(`Protected: ${path}`);
        process.exitCode = 1;
        return;
      }
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      if (result.status === "nothing") {
        const notes = result.notes.length ? result.notes : [`No owned herdr-bots installation found in ${result.binDir}.`];
        for (const note of notes) console.log(note);
        return;
      }
      console.log(`Removed herdr-bots global launchers from ${result.binDir}`);
      for (const path of result.removed) console.log(`  removed ${path}`);
      for (const path of result.missing) console.log(`  already missing ${path}`);
      if (result.installRootRemoved) console.log(`Removed copied CLI assets: ${result.installRoot}`);
      else if (result.removed.includes(result.manifestFile)) {
        console.log(`Removed copied CLI assets under ${result.installRoot}.`);
      }
      for (const note of result.notes) console.log(note);
    });
}
