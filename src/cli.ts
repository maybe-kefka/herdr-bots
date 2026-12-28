import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Command } from "commander";
import pc from "picocolors";
import { registerCommands } from "./commands/index.js";
import { PACKAGE_ROOT } from "./workspace/paths.js";
import { BOTS_SKILL_MANUAL } from "./workspace/skill-manual.js";

declare const __HERDR_BOTS_VERSION__: string | undefined;

function readPackageVersion(): string {
  if (typeof __HERDR_BOTS_VERSION__ === "string" && __HERDR_BOTS_VERSION__) {
    return __HERDR_BOTS_VERSION__;
  }
  try {
    const pkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")) as {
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
    .option("--skill", "Print full agent usage manual (Markdown)")
    .showHelpAfterError("(add --help for usage information)");

  registerCommands(program, passthrough);

  program.action((opts) => {
    if (opts.skill) {
      process.stdout.write(BOTS_SKILL_MANUAL);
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
  if (argv.slice(2).length === 1 && argv[2] === "--skill") {
    process.stdout.write(BOTS_SKILL_MANUAL);
    return;
  }

  try {
    const delimiter = argv.indexOf("--", 2);
    const mainArgv = delimiter === -1 ? argv : argv.slice(0, delimiter);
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
