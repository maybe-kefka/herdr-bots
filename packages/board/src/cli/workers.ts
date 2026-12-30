import { readFileSync } from "node:fs";
import type { Command } from "commander";
import { executeClose } from "../runner/collab-close.js";
import { executeReply } from "../runner/collab.js";

interface ReportFlags {
  result?: string;
  blocked?: string | boolean;
  scope?: string;
  to?: string;
  file?: string[];
  stdin?: boolean;
  json?: boolean;
}

export function registerWorkerCommands(program: Command): void {
  program.command("reply [message]")
    .description("Report a bound Worker's result or blocker to its original starter")
    .option("--result <text>", "Report a result")
    .option("--blocked [text]", "Report a blocker using inline text, the message or --stdin")
    .option("--stdin", "Read the message from standard input")
    .option("--file <path>", "Append a reference (repeatable)", (file, files: string[]) => [...files, file], [])
    .option("--scope <scope>", "Override the scope label")
    .option("--to <target>", "Specify the original starter")
    .option("--json", "Print the delivery receipt")
    .action((message: string | undefined, flags: ReportFlags) => {
      const { result, blocked, scope, to, file: files } = flags;
      const receipt = executeReply({ message, result, blocked, scope, to, files,
        stdin: flags.stdin ? readFileSync(0, "utf8") : undefined });
      if (flags.json) console.log(JSON.stringify(receipt));
      else if (receipt.status === "queued") console.log(`Queued ${receipt.kind} to ${receipt.to} | id=${receipt.id}`);
      else console.log(`Sent [${receipt.kind.toUpperCase()}] to ${receipt.to}`);
    });

  program.command("close <targets...>")
    .description("Reclaim owned Worker terminals after accepting their reports")
    .option("--tree", "Include descendants and close them first")
    .option("--json", "Print a result for each terminal")
    .action(async (targets: string[], flags: { tree?: boolean; json?: boolean }) => {
      const outcome = await executeClose(targets, { tree: flags.tree });
      if (flags.json) console.log(JSON.stringify(outcome.results));
      else for (const result of outcome.results) {
        if (result.ok) console.log(`closed ${result.address} (${result.operation})`);
        else console.error(`failed ${result.address ?? result.id} [${result.stage}]: ${result.error}`);
      }
      if (!outcome.ok) process.exitCode = 1;
    });
}
