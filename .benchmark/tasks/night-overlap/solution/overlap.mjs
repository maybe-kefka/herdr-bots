export function overlap(a,b) {
  const minutes = t => Number(t.slice(0,2))*60 + Number(t.slice(3))
  const end = ([s,e]) => minutes(e) + (e < s ? 1440 : 0)
  return Math.max(0, Math.min(end(a), end(b)) - Math.max(minutes(a[0]), minutes(b[0])))
}
