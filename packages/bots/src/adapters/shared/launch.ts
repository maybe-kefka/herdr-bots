import { basename } from "node:path";

export function commandBase(token = ""): string {
  return basename(token.replace(/\\/g, "/")).toLowerCase();
}

function isNode(token: string): boolean {
  return /^node(?:\.exe)?$/.test(commandBase(token));
}

function objectArgument(raw: string): object | null {
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

// Only unwrap the launcher forms emitted by buildAgentHcRunArgs. Never execute the inline script.
export function launchCommand(argv: readonly string[], expected: Record<string, string> = {}, launcherEntry?: string): readonly string[] {
  let index = 0;
  if (commandBase(argv[0]) === "env") {
    index++;
    while (/^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[index] ?? "")) {
      const assignment = argv[index++];
      const key = assignment.slice(0, assignment.indexOf("="));
      if (Object.hasOwn(expected, key) && assignment !== `${key}=${expected[key]}`) return [];
    }
    if (argv[index] === "--") index++;
  } else if (isNode(argv[0]) && argv[1] === "-e") {
    if (!argv[2]?.startsWith("Object.assign(process.env, JSON.parse(process.argv[1]));") || argv[3] !== "--") return [];
    const env = objectArgument(argv[4]);
    if (!env || Object.entries(expected).some(([key, value]) => !Object.hasOwn(env, key) || Reflect.get(env, key) !== value)) return [];
    index = 5;
  }
  if (isNode(argv[index]) && argv[index + 2] === "--internal-launch-env") {
    const entry = commandBase(argv[index + 1]);
    if (entry !== "bots.mjs" && entry !== "entry.js" && (!launcherEntry || argv[index + 1] !== launcherEntry)) return [];
    if (!objectArgument(argv[index + 3])) return [];
    index += 4;
  }
  return argv.slice(index);
}
