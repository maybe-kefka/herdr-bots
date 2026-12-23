export default ({ probe }) => {
  const defaults = { launch: { cli: 'pi', args: ['-v'] } }
  const bots = { worker: { launch: { cli: 'other' } }, 'p:worker': { launch: 'shared' } }
  const shared = { cli: 'agy', env: { SAMPLE: 'one' } }
  const config = { defaults, bots, profiles: { shared }, roles: {
    't/dev': { skills: { cwd: false } }, 't/review': { launch: { cli: 'codex' } },
  } }
  probe('select', [
    ['整套替换', [config, 'p:worker', 't/review'], { cli: 'codex' }],
    ['只改技能时沿用 Bot', [config, 'p:worker', 't/dev'], shared],
    ['完整引用', [config, 'q:worker'], defaults.launch],
    ['普通 Bot', [config, 'worker'], { cli: 'other' }],
    ['未知配置', [{}, 'nobody'], null],
    ['未知 profile', [{ defaults: { launch: 'absent' } }, 'nobody'], null],
    ['原型不能充当 profile', [{ defaults: { launch: 'constructor' }, profiles: {} }, 'nobody'], null],
  ])
}
