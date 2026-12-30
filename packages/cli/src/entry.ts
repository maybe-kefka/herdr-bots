import { runTerminalDeliveryHolder } from "@herdr-bots/hc/delivery";
import { confirmCollabDelivery, runtimeEntriesFor, withRuntimeEntries } from "@herdr-bots/bots";
import { runBotsEntry } from "./index.js";

await withRuntimeEntries(runtimeEntriesFor(import.meta.filename), () =>
  runBotsEntry((home, id) => runTerminalDeliveryHolder({ home, id, confirm: confirmCollabDelivery })));
