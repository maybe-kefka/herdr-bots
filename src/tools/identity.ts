import { resolveCapabilityIdentity as coreResolveCapabilityIdentity } from "@herdr-bots/bots/tools";
import { bindBoardConfig } from "../config/local-config.js";

export const resolveCapabilityIdentity = bindBoardConfig(coreResolveCapabilityIdentity);

export type { CapabilityIdentityOptions, CapabilityIdentity } from "@herdr-bots/bots/tools";
