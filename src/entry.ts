import { runCli } from "./cli.js";

import { runWithEnvironment } from "./config/launch-env.js";
import { runDeliveryLoop } from "./board/store/index.js";

if (process.argv[2] === "--internal-board-deliver") {
  try {
    runDeliveryLoop(process.argv[3], process.argv[4]);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
} else if (process.argv[2] === "--internal-launch-env") {
  try {
    process.exitCode = runWithEnvironment(process.argv.slice(3));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
} else {
  await runCli(process.argv);
}
