export default ({ json, input, check, equal }) => {
  const slots = JSON.parse(input('slots.json'))
  const fits = list => list.every((x,i) => x && (!i || list[i-1][2]+5 <= x[1]))
  const sum = list => list.reduce((s,x)=>s+x[3],0)
  const list = Array.isArray(json?.shows) ? json.shows.map(id=>slots.find(x=>x[0]===id)) : []
  check('场次及换场时间', !!list.length && fits(list))
  if (!fits(list)) return
  const best = Math.max(...Array.from({length:2**slots.length}, (_,i) => slots.filter((_,j)=>i & (1<<j))).filter(fits).map(sum))
  equal('汇总无误', json?.total, sum(list))
  equal('收益最优', sum(list), best)
}
