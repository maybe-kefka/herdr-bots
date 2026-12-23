export function isInheritedEnvKey(key) {
  return /^BOTS_/i.test(key) || key.toUpperCase() === "HERDR_BOTS_HOME";
}

export function cleanInheritedEnv(env = process.env) {
  const removed = [];
  for (const key of Object.keys(env)) {
    if (!isInheritedEnvKey(key)) continue;
    delete env[key];
    removed.push(key);
  }
  return removed;
}

cleanInheritedEnv();
