export function select(config, ref, role) {
  const spec = config.roles?.[role]?.launch ?? config.bots?.[ref]?.launch ?? config.defaults?.launch
  return typeof spec === 'string' ? config.profiles?.[spec] ?? null : spec ?? null
}
