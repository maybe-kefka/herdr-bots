export function isAgentEnv(env: NodeJS.ProcessEnv): boolean {
  return Boolean(
    env.BOTS_CURRENT_BOT || env.BOTS_CURRENT_TEAM || env.BOTS_CURRENT_ROLE ||
    env.BOTS_TASK_ID || env.BOTS_TEAM_RUN_ID,
  );
}

// Task roles and permissions are resolved against the live task, never a session profile.
export function taskActorInputFromEnv(env: NodeJS.ProcessEnv) {
  const agent = isAgentEnv(env);
  return { hcTerminalId: env.HC_TERMINAL_ID?.trim() || null, agent, human: !agent };
}
