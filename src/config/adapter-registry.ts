import { AdapterRegistry as CoreRegistry } from "@herdr-bots/bots/config";
import { runtimeEntries } from "./runtime-entries.js";

export class AdapterRegistry extends CoreRegistry {
  constructor(metaDir?: string) {
    super(metaDir, runtimeEntries());
  }
}
