import { isAgentEnv as isCoreAgent } from "@herdr-bots/bots/workspace";

export function isAgentEnv(env: NodeJS.ProcessEnv): boolean {
  return isCoreAgent(env) || Boolean(env.BOTS_TASK_ID);
}

// Task roles and permissions are resolved against the live task, never a session profile.
export function taskActorInputFromEnv(env: NodeJS.ProcessEnv) {
  const agent = isAgentEnv(env);
  return { hcTerminalId: env.HC_TERMINAL_ID?.trim() || null, agent, human: !agent };
}
