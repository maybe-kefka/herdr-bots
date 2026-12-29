import { loadConfig, resolveEffectiveSpawnPolicy } from "../config/local-config.js";
import { normalizeHomePath } from "../workspace/paths.js";
import { parseBotRef } from "../workspace/peers.js";
import { getBot } from "../workspace/registry.js";
import { evaluateEffectiveSpawnPolicy, parseEffectiveSpawnPolicy } from "../workspace/spawn-policy.js";

export interface StandaloneSpawnCheck {
  env: NodeJS.ProcessEnv;
  callerHome: string;
  targetHome: string;
  targetKey: string;
  targetLabel: string;
}

/** Enforce a standalone Bot caller's live effective policy and propagated session policy. */
export function enforceStandaloneSpawn(check: StandaloneSpawnCheck): void {
  const { env, callerHome, targetHome, targetKey, targetLabel } = check;
  const liveHome = normalizeHomePath(env.HERDR_BOTS_HOME?.trim() || callerHome);
  const currentRefValue = env.BOTS_CURRENT_BOT?.trim();
  if (!currentRefValue) {
    throw new Error(`Spawn denied: missing BOTS_CURRENT_BOT identity for ${targetLabel}.`);
  }
  const callerRef = parseBotRef(currentRefValue, { homeOpts: liveHome, callerCwd: liveHome });
  const callerBot = getBot(callerRef.botName, callerRef.targetHome);
  const liveConfig = loadConfig(liveHome);
  const settingsRef = env.BOTS_CURRENT_BOT_REF?.trim() || callerRef.raw;
  const livePolicy = resolveEffectiveSpawnPolicy(liveConfig, callerBot, settingsRef).policy;
  if (!evaluateEffectiveSpawnPolicy(livePolicy, targetHome, targetKey)) {
    throw new Error(
      `Spawn denied: bot "${callerBot.name}" policy does not allow spawning ${targetLabel} (${targetKey} in ${targetHome}).`
    );
  }
  const propagated = env.BOTS_CURRENT_SPAWN?.trim();
  if (propagated) {
    let envPolicy;
    try {
      envPolicy = parseEffectiveSpawnPolicy(propagated, "Invalid BOTS_CURRENT_SPAWN");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Spawn denied: ${message}`);
    }
    if (!evaluateEffectiveSpawnPolicy(envPolicy, targetHome, targetKey)) {
      throw new Error(
        `Spawn denied by propagated BOTS_CURRENT_SPAWN policy for ${targetLabel} (${targetKey} in ${targetHome}).`
      );
    }
  }
}
