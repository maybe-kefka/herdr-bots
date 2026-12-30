import { runBotsEntry } from "@herdr-bots/cli";
import { confirmCollabDelivery, runCli } from "./cli.js";
import { runtimeEntriesFor, withRuntimeEntries } from "./config/runtime-entries.js";
import { runDeliveryHolder } from "./board/store/collab.js";

await withRuntimeEntries(runtimeEntriesFor(import.meta.filename), () =>
  runBotsEntry((home, id) => runDeliveryHolder(home, id, confirmCollabDelivery), runCli));
