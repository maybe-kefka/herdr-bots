export function next(id, busy, returns, fresh) {
  if (busy.includes(id)) return null
  const pending = returns.filter(t => t.owner === id)
  if (pending.length) return pending.at(-1)
  return fresh.shift() ?? null
}
