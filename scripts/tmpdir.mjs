import { accessSync, constants } from "node:fs";

function usable(path) {
  try {
    accessSync(path, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

// Keep temporary fixtures off small tmpfs mounts unless the caller chose a directory.
export function ensureTmpdir(env = process.env, platform = process.platform, usableDir = usable) {
  if (env.TMPDIR) return env.TMPDIR;
  if (platform !== "win32" && usableDir("/var/tmp")) {
    env.TMPDIR = "/var/tmp";
    return env.TMPDIR;
  }
  return undefined;
}
