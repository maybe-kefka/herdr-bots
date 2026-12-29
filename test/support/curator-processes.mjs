// Preloaded only by the isolated curator CLI. Windows cannot execute shebang scripts directly.
import childProcess from "node:child_process";
import { existsSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

for (const method of ["execFileSync", "spawnSync"]) {
  const run = childProcess[method];
  childProcess[method] = (command, ...rest) => {
    if (command !== "memvid" && command !== "uv") return run(command, ...rest);
    const binary = join(process.env.CURATOR_TEST_BIN, command);
    const script = `${binary}.cjs`;
    // Keep ENOENT real and confined to the fixture even if the host has these tools installed.
    if (!existsSync(script)) return run(binary, ...rest);
    const [args, options] = rest;
    return run(process.execPath, [script, ...args], options);
  };
}
syncBuiltinESMExports();
