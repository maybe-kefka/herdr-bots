export default ({ text, check }) => {
  const lines = text.trim().split(/\r?\n/).filter(x => x.trim())
  check('四个阶段与篇幅', lines.length === 4 && lines.every((s,i) => s.startsWith((i+1)+'.')) && [...text].length <= 450)
  const includes = (i, ...keys) => keys.every(k => lines[i]?.includes(k))
  check('预览字段', includes(0, 'bots resolve', 'cwd', 'mode', 'watcher.owner'))
  check('排队与交付分离', includes(1, 'bots run','--bg','--async','target','watcher','pending','排队'))
  check('原地解除阻塞', includes(2, 'delivery=blocked', '操作者','原终端','watcher') && !/重新派发|开新终端/.test(lines[2]))
  check('先核实再回报', includes(3,'验收','hc get "$HC_TERMINAL_ID"','labels.owner','hc send','[RESULT]') && lines[3].indexOf('hc get') < lines[3].indexOf('hc send'))
}
