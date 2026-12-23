export function overlap(a,b) {
  const m = t => Number(t.slice(0,2))*60 + Number(t.slice(3))
  return Math.min(m(a[1]),m(b[1])) - Math.max(m(a[0]),m(b[0]))
}
