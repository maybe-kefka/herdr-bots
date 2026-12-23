export function select(config, ref, role) {
  const get = (map, key) => map && key !== undefined && Object.hasOwn(map, key) ? map[key] : undefined
  const spec = get(config.roles, role)?.launch ?? get(config.bots, ref)?.launch ?? config.defaults?.launch
  return typeof spec === 'string' ? get(config.launches, spec) ?? null : spec ?? null
}
