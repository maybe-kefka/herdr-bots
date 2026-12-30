export function isAgentEnv(env: NodeJS.ProcessEnv): boolean {
  return Boolean(
    env.BOTS_CURRENT_BOT || env.BOTS_CURRENT_TEAM || env.BOTS_CURRENT_ROLE ||
    env.BOTS_TEAM_RUN_ID,
  );
}
