export default ({ json, equal }) => {
  equal('重叠明细', Array.isArray(json?.pairs) && json.pairs.every(row =>
    Array.isArray(row) && row.length === 3 && typeof row[0] === 'string' &&
    typeof row[1] === 'string' && Number.isInteger(row[2])) ? [...json.pairs].sort() : null, [['A','B',40],['A','E',20],['B','E',15],['F','G',10]])
  equal('报告对数', json?.count, 4)
  equal('报告分钟数', json?.minutes, 85)
}
