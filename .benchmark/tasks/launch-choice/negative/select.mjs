export function select(config, ref, role) {
  const spec = config.roles?.[role]?.launch ?? config.bots?.[ref]?.launch ?? config.defaults?.launch
  return typeof spec === 'string' ? config.launches?.[spec] ?? null : spec ?? null
}
