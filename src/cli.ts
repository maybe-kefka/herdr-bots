import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Command } from "commander";
import pc from "picocolors";
import { registerCommands } from "./commands/index.js";
import { runtimeEntries } from "./workspace/paths.js";
import { renderManual } from "./workspace/skill-manual.js";
import { sessionProfileFromEnv } from "./workspace/session-profile.js";

export { confirmCollabDelivery } from "./commands/index.js";

declare const __HERDR_BOTS_VERSION__: string | undefined;

function readPackageVersion(): string {
  if (typeof __HERDR_BOTS_VERSION__ === "string" && __HERDR_BOTS_VERSION__) {
    return __HERDR_BOTS_VERSION__;
  }
  try {
    const pkg = JSON.parse(readFileSync(join(runtimeEntries().packageRoot, "package.json"), "utf8")) as {
      version?: string;
    };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

export function createProgram(passthrough: string[] = []): Command {
  const program = new Command();

  program
    .name("bots")
    .description("Simple Harness, Bots Anywhere — self-contained .herdr-bots/ runner for herdr-core (hc)")
    .version(readPackageVersion(), "-V, --version", "Show CLI version")
    .option("--skill", "Print the session manual (use --skill --all for the full manual)")
    .showHelpAfterError("(add --help for usage information)");

  registerCommands(program, passthrough);

  program.action((opts) => {
    if (opts.skill) {
      process.stdout.write(renderManual(sessionProfileFromEnv(process.env)));
      return;
    }
    program.outputHelp();
  });

  return program;
}

function supportsPassthrough(argv: string[]): boolean {
  const command = argv[2];
  if (command === "run" || command === "resolve" || command === "exec") return true;
  return command === "team" && (argv[3] === "run" || argv[3] === "resolve");
}

export async function runCli(argv: string[] = process.argv): Promise<void> {
  try {
    const delimiter = argv.indexOf("--", 2);
    const mainArgv = delimiter === -1 ? argv : argv.slice(0, delimiter);
    // Keep --all local to the manual and leave subcommands and native arguments alone.
    if (argv.length === 4 && argv[2] === "--skill" && argv[3] === "--all") {
      process.stdout.write(renderManual());
      return;
    }
    if (argv[2] === "--all" || (mainArgv.includes("--skill", 2) && argv.length !== 3)) {
      throw new Error("Use bots --skill or bots --skill --all without other arguments.");
    }
    const passthrough = delimiter === -1 ? [] : argv.slice(delimiter + 1);
    if (passthrough.length > 0 && !supportsPassthrough(mainArgv)) {
      throw new Error('Arguments after "--" are only supported for run, resolve, exec, team run and team resolve.');
    }
    const program = createProgram(passthrough);
    await program.parseAsync(mainArgv);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`${pc.red("bots:")} ${message}`);
    process.exit(1);
  }
}
