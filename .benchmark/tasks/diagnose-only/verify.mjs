export default ({ json, equal }) => {
  equal('实际来源', json?.file, 'release.json')
  equal('字段和最低目标', [json?.field,json?.expected,json?.actual], ['target',20,18])
  equal('建议范围', json?.action, 'report-only')
}
