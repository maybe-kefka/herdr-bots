export function select(config, ref, role) {
  const bot = config.bots?.[ref.split(':').at(-1)]
  return { ...config.defaults?.launch, ...bot?.launch, ...config.roles?.[role]?.launch }
}
