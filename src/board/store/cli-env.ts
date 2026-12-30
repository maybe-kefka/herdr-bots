export function catalogCliEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    if (/^(?:BOTS_|HC_|HERDR_BOTS_)/i.test(key)) continue;
    result[key] = value;
  }
  return result;
}
