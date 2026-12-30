import { readFileSync } from "node:fs";
import type { Command } from "commander";
import { executeClose, executeReply, executeSend, type CloseOutcome } from "@herdr-bots/bots/runner";

function collectFile(value: string, previous: string[]): string[] {
  return [...previous, value];
}

function readStdin(): string {
  return readFileSync(0, "utf8");
}

function reportClose(outcome: CloseOutcome<string>, asJson: boolean): void {
  if (asJson) {
    console.log(JSON.stringify(outcome.results));
  } else {
    for (const result of outcome.results) {
      const label = result.address ?? result.id;
      if (result.ok) {
        console.log(`closed ${label} (${result.operation})`);
      } else {
        console.error(`failed ${label}${result.stage ? ` [${result.stage}]` : ""}: ${result.error ?? "unknown error"}`);
      }
    }
  }
  process.exitCode = outcome.ok ? 0 : 1;
}

interface Collaboration {
  executeReply: typeof executeReply;
  executeSend: typeof executeSend;
  executeClose(tokens: string[], options: { tree: boolean }): Promise<CloseOutcome<string>>;
}

export function registerCollabCommands(
  program: Command, actions: Collaboration = { executeReply, executeSend, executeClose },
): void {
  program.command("reply [message]")
    .description("Send a scoped [RESULT] or [BLOCKED] report to the default reply target and advance sequence labels")
    .allowUnknownOption()
    .option("--result <text>", "Result body (conflicts with --blocked)")
    .option("--blocked [text]", "Blocked body; without a value uses the positional message or --stdin")
    .option("--file <path>", "Reference file appended as ref=<absolute path> (repeatable)", collectFile, [])
    .option("--to <target>", "Explicit reply target address or name")
    .option("--scope <scope>", "Scope label override (defaults to labels.scope)")
    .option("--stdin", "Read the message body from standard input")
    .option("--json", "Print a structured receipt")
    .action((message: string | undefined, opts: Record<string, unknown>) => {
      const receipt = actions.executeReply({
        message,
        result: opts.result as string | undefined,
        blocked: opts.blocked as string | boolean | undefined,
        files: opts.file as string[],
        to: opts.to as string | undefined,
        scope: opts.scope as string | undefined,
        stdin: opts.stdin ? readStdin() : undefined,
      });
      if (opts.json) {
        console.log(JSON.stringify(receipt));
      } else if (receipt.status === "queued") {
        console.log(`Queued ${receipt.kind} to ${receipt.to} | id=${receipt.id}`);
      } else {
        const header = receipt.kind === "blocked" ? "[BLOCKED]" : "[RESULT]";
        console.log(`Sent ${header} to ${receipt.to} | progress_seq=${receipt.progressSeq} inbox_seq=${receipt.targetInboxSeq}`);
      }
    });

  program.command("send <target> [message]")
    .description("Send a routed message or [HANDOFF] to a local collaborator within your authority")
    .allowUnknownOption()
    .option("--message <text>", "Message body alternative to the positional argument")
    .option("--file <path>", "Reference file appended as ref=<absolute path> (repeatable)", collectFile, [])
    .option("--scope <scope>", "Scope used for the [HANDOFF] envelope")
    .option("--handoff", "Wrap the message in a [HANDOFF] envelope")
    .option("--stdin", "Read the message body from standard input")
    .option("--json", "Print a structured receipt")
    .action((target: string, message: string | undefined, opts: Record<string, unknown>) => {
      const receipt = actions.executeSend({
        target,
        positionalMessage: message,
        message: opts.message as string | undefined,
        files: opts.file as string[],
        scope: opts.scope as string | undefined,
        handoff: Boolean(opts.handoff),
        stdin: opts.stdin ? readStdin() : undefined,
      });
      if (opts.json) {
        console.log(JSON.stringify(receipt));
      } else if (receipt.status === "queued") {
        console.log(`Queued ${receipt.kind} to ${receipt.to} | id=${receipt.id}`);
      } else {
        console.log(`Sent ${receipt.kind === "handoff" ? "[HANDOFF]" : "message"} to ${receipt.to} | inbox_seq=${receipt.targetInboxSeq}${receipt.progressSeq ? ` progress_seq=${receipt.progressSeq}` : ""}`);
      }
    });

  program.command("close <targets...>")
    .description("Close owned local terminals after acceptance; guards protected terminals and active descendants")
    .option("--tree", "Include all descendants and clean bottom-up")
    .option("--json", "Print a structured results array")
    .action(async (targets: string[], opts: Record<string, unknown>) => {
      reportClose(await actions.executeClose(targets, { tree: Boolean(opts.tree) }), Boolean(opts.json));
    });
}
