import type { Command } from "commander";
import pc from "picocolors";
import { runDoctor } from "@herdr-bots/bots/runner";
import { workspaceHomeOpts } from "../cli-helpers.js";

export function registerDoctorCommand(program: Command, diagnose = runDoctor): void {
  program
    .command("doctor")
    .description("Verify .herdr-bots/, hc, launch settings, CLIs, bots, peers, and repos")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--json", "Output JSON", false)
    .action(async (opts) => {
      const report = await diagnose(workspaceHomeOpts(opts));
      if (opts.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(`${pc.dim("herdr-bots package:")} ${report.packageRoot}`);
        console.log(`${pc.dim("bots home:")}          ${report.home} (${report.homeResolvedBy})`);
        for (const check of report.checks) {
          const badge = check.ok ? pc.green("[OK]") : pc.red("[FAIL]");
          console.log(`  ${badge} ${check.name}: ${check.detail}`);
        }
      }
      if (!report.ok) {
        process.exitCode = 1;
      }
    });
}
