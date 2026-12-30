import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Command } from "commander";
import pc from "picocolors";
import { registerCommands as registerCoreCommands } from "./commands/index.js";
import { runtimeEntries, sessionProfileFromEnv, runWithEnvironment } from "@herdr-bots/bots";
import { renderManual } from "./skill-manual.js";

export { renderManual, BOTS_SKILL_MANUAL } from "./skill-manual.js";

export interface ProgramOptions {
  registerCommands?: typeof registerCoreCommands;
  manual?: (all: boolean) => string;
}

function manual(all: boolean): string {
  return renderManual(all ? undefined : sessionProfileFromEnv(process.env));
}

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

export function createBotsProgram(passthrough: string[] = [], options: ProgramOptions = {}): Command {
  const program = new Command();

  program
    .name("bots")
    .description("Simple Harness, Bots Anywhere — self-contained .herdr-bots/ runner for herdr-core (hc)")
    .version(readPackageVersion(), "-V, --version", "Show CLI version")
    .option("--skill", "Print the session manual (use --skill --all for the full manual)")
    .showHelpAfterError("(add --help for usage information)");

  (options.registerCommands ?? registerCoreCommands)(program, passthrough);

  program.action((opts) => {
    if (opts.skill) {
      process.stdout.write((options.manual ?? manual)(false));
      return;
    }
    program.outputHelp();
  });

  return program;
}

export async function runBotsEntry(
  deliver: (home: string, id: string) => Promise<void>, run = runBotsCli,
): Promise<void> {
  if (process.argv[2] === "--internal-terminal-deliver") {
    await deliver(process.argv[3], process.argv[4]);
  } else if (process.argv[2] === "--internal-launch-env") {
    try {
      process.exitCode = runWithEnvironment(process.argv.slice(3));
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  } else {
    await run(process.argv);
  }
}

function supportsPassthrough(argv: string[]): boolean {
  const command = argv[2];
  if (command === "run" || command === "resolve" || command === "exec") return true;
  return command === "team" && (argv[3] === "run" || argv[3] === "resolve");
}

export async function runBotsCli(argv: string[] = process.argv, options: ProgramOptions = {}): Promise<void> {
  try {
    const delimiter = argv.indexOf("--", 2);
    const mainArgv = delimiter === -1 ? argv : argv.slice(0, delimiter);
    // Keep --all local to the manual and leave subcommands and native arguments alone.
    if (argv.length === 4 && argv[2] === "--skill" && argv[3] === "--all") {
      process.stdout.write((options.manual ?? manual)(true));
      return;
    }
    if (argv[2] === "--all" || (mainArgv.includes("--skill", 2) && argv.length !== 3)) {
      throw new Error("Use bots --skill or bots --skill --all without other arguments.");
    }
    const passthrough = delimiter === -1 ? [] : argv.slice(delimiter + 1);
    if (passthrough.length > 0 && !supportsPassthrough(mainArgv)) {
      throw new Error('Arguments after "--" are only supported for run, resolve, exec, team run and team resolve.');
    }
    const program = createBotsProgram(passthrough, options);
    await program.parseAsync(mainArgv);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`${pc.red("bots:")} ${message}`);
    process.exit(1);
  }
}
