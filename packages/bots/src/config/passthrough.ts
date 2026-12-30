// 运行时透传参数的护栏：允许会话延续与普通非托管参数，拒绝绕过托管安全、信任、隔离和上下文边界的参数。
const MANAGED_LONG_FLAGS = new Set([
  "--dangerously-skip-permissions",
  "--dangerously-bypass-approvals-and-sandbox",
  "--dangerously-bypass-hook-trust",
  "--yolo",
  "--full-auto",
  "--approve",
  "--no-approve",
  "--ask-for-approval",
  "--sandbox",
  "--mode",
  "--tools",
  "--exclude-tools",
  "--agent-dir",
  "--session-dir",
  "--no-session",
  "--no-daemon",
  "--cd",
  "--add-dir",
  "--config",
  "--settings",
  "--append-system-prompt",
  "--prompt",
  "--print",
  "--no-context-files",
  "--no-skills",
  "--skill",
  "--cli",
  "--provider",
  "--model",
  "--thinking",
  "--effort",
]);

const CONTINUATION_LONG_FLAGS = new Set([
  "--continue",
  "--resume",
  "--conversation",
  "--session",
  "--session-id",
  "--fork",
]);

function managedShortFlag(cli: string, token: string): string | null {
  if (token === "-na" || token.startsWith("-na=")) return "-na";
  if (token === "-c") {
    // pi 与 agy 将 -c 作为 --continue；codex 与未知 CLI 将 -c 视为配置或托管参数。
    return cli === "pi" || cli === "agy" ? null : token;
  }
  if (/^-[acCmps]/.test(token)) return token.slice(0, 2);
  return null;
}

export function isSessionContinuationArg(cli: string, token: string): boolean {
  if (token.startsWith("--")) {
    return CONTINUATION_LONG_FLAGS.has(token.split("=", 1)[0]);
  }
  if ((cli === "pi" || cli === "agy") && token === "-c") return true;
  if (token === "-r" || token.startsWith("-r=")) return true;
  if (cli === "codex" && (token === "resume" || token === "fork")) return true;
  return false;
}

export interface PassthroughValidationOptions {
  ephemeral?: boolean;
}

export function validatePassthroughArgs(
  cli: string,
  args: string[],
  options: PassthroughValidationOptions = {},
): void {
  for (const token of args) {
    if (token.includes("\0")) {
      throw new Error("Runtime CLI arguments after -- must not contain NUL bytes.");
    }
    if (token.startsWith("--")) {
      const flag = token.split("=", 1)[0];
      if (MANAGED_LONG_FLAGS.has(flag)) {
        throw new Error(`Managed argument "${flag}" cannot be passed after --; configure it through bots options or config.`);
      }
      continue;
    }
    if (token.startsWith("-") && token.length > 1) {
      const managed = managedShortFlag(cli, token);
      if (managed) {
        const reason = managed === "-c" && cli === "codex" ? " (codex uses -c for config)" : "";
        throw new Error(`Managed argument "${managed}"${reason} cannot be passed after --; configure it through bots options or config.`);
      }
    }
  }
  if (options.ephemeral) {
    const continuation = args.filter(token => isSessionContinuationArg(cli, token));
    if (continuation.length > 0) {
      throw new Error(`--ephemeral cannot be combined with session continuation arguments after --: ${continuation.join(" ")}`);
    }
  }
}
