import {
  buildCliCommand as build, composeContext as coreComposeContext, type AdapterBuildOptions as CoreOptions,
} from "@herdr-bots/bots/adapters";
import { runtimeEntries, withRuntimeEntries, bindRuntime } from "../config/runtime-entries.js";
import type { BotDefinition, ResolvedLaunch, SessionPromptProfile } from "../types.js";
import { sessionProfile } from "../workspace/session-profile.js";
import { planSessionRules } from "../workspace/session-rules.js";

export const composeContext = bindRuntime(coreComposeContext);

export { planSinglePromptFile, planToolIndex, renderComposedPrompt } from "@herdr-bots/bots/adapters";
export { readSessionRules } from "../workspace/session-rules.js";

export interface AdapterBuildOptions extends CoreOptions {
  boardEnabled?: boolean;
  sessionProfile?: SessionPromptProfile;
}

export function buildCliCommand(bot: BotDefinition, launch: ResolvedLaunch, options: AdapterBuildOptions = {}) {
  const boardEnabled = Boolean(options.boardEnabled);
  return withRuntimeEntries(runtimeEntries(), () => build(bot, launch, {
    ...options,
    createProfile: facts => sessionProfile({ ...facts, boardEnabled }),
    planRules(profile, dir, extra) {
      const extended = options.sessionProfile ?? { ...profile, boardEnabled, taskRole: "none" as const, taskId: null };
      return planSessionRules(extended, dir, extra);
    },
    adapterFields: { boardEnabled },
  }));
}
