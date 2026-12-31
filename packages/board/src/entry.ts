import { runBoardCli } from "./cli/index.js";
import { runtimeEntriesFor, withRuntimeEntries } from "./config/runtime-entries.js";
import { confirmCollabDelivery } from "./runner/collab-delivery.js";
import { runDeliveryHolder } from "@herdr-bots/collab/delivery";

await withRuntimeEntries(runtimeEntriesFor(import.meta.filename), async () => {
  if (process.argv[2] === "--internal-terminal-deliver") {
    await runDeliveryHolder(process.argv[3], process.argv[4], confirmCollabDelivery);
  } else {
    await runBoardCli();
  }
});
