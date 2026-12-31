import { execFile } from "node:child_process";

export interface BoardCommand {
  readonly entry: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
}

export interface BoardCommandResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly error?: string;
}

export function defaultCommandExecutor(
  command: BoardCommand,
  errorMessage: (error: Error) => string = error => error.message,
): Promise<BoardCommandResult> {
  return new Promise((resolvePromise) => {
    execFile(process.execPath, [command.entry, ...command.args], {
      cwd: command.cwd,
      env: command.env,
      timeout: command.timeoutMs,
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
      shell: false,
      windowsHide: true,
    }, (error, stdout, stderr) => {
      const numericCode = error && typeof error.code === "number" ? error.code : null;
      resolvePromise({
        status: error ? numericCode : 0,
        stdout: typeof stdout === "string" ? stdout : "",
        stderr: typeof stderr === "string" ? stderr : "",
        ...(error && numericCode === null ? { error: errorMessage(error) } : {}),
      });
    });
  });
}
