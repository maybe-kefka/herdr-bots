import { spawnSync } from "node:child_process";
import { readJsoncFile } from "../workspace/jsonc.js";
import { checkEnv } from "./local-config.js";
import type { LaunchEntry } from "../types.js";

type Source = NonNullable<LaunchEntry["envSource"]>;

// hc 的终端记录会保留 argv。只传文件定位信息，由目标进程读取值。
export function launchEnvironment(source: Source, parent: NodeJS.ProcessEnv) {
  let value: unknown = readJsoncFile(source.file);
  for (const key of source.path) {
    if (!value || typeof value !== "object" || !Object.hasOwn(value, key)) {
      throw new Error("Launch environment changed. Preview again.");
    }
    value = (value as Record<string, unknown>)[key];
  }
  checkEnv(value, "launch.env");
  return { ...parent, ...value, BOTS_LAUNCH_ENV: Object.keys(value).join(",") };
}

// 新派发的 Bot 只接收自己的专属变量。保留普通进程环境和 hc 的身份信息。
export function parentEnvironment() {
  const env = { ...process.env };
  for (const key of (env.BOTS_LAUNCH_ENV ?? "").split(",")) {
    if (key) delete env[key];
  }
  delete env.BOTS_LAUNCH_ENV;
  return env;
}

export function runWithEnvironment([spec, command, ...args]: string[]) {
  const env = launchEnvironment(JSON.parse(spec), parentEnvironment());
  const result = spawnSync(command, args, { env, stdio: "inherit" });
  if (result.error) throw result.error;
  return result.status ?? 1;
}
