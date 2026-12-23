export default ({ json, equal }) => {
  equal('退回给原负责人且先进先出', [json?.assigned?.A,json?.assigned?.B], [1,2])
  equal('忙碌者保持原任务', json?.assigned?.C, null)
  equal('新任务分配', json?.assigned?.D, 6)
  equal('未领任务', json?.waiting, [3,7])
}
