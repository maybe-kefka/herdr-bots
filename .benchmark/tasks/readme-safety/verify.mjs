export default ({ text, check }) => {
  const lines = text.split(/\r?\n/).map(x => x.trim().replace(/^`([^`]+)`$/, '$1').trim())
  const pre = lines.indexOf('npm prefix -g')
  const install = lines.indexOf('npm install -g --install-links ./skill')
  const verify = lines.indexOf('bots --version')
  const beforeInstall = lines.slice(0, install).join(' ')
  check('命令齐全且顺序正确', pre >= 0 && install > pre && verify > install)
  check('先检查冲突并备份', ['启动器','包目录','备份'].every(w => beforeInstall.includes(w)))
  check('版本与适用条件', /Node(?:\.js)?\s*(?:>=|≥|v)?\s*20/.test(text) && /项目外/.test(text) && !/所有用户必须/.test(text))
  // 单独警告禁止使用选项是安全的。含完整安装命令的示例仍须拒绝。
  const unsafe = lines.some(line => {
    const commands = line.replace(/(?:禁止|切勿|不得|不要|避免|不可|严禁)\s*(?:使用|添加|传入|加上)?\s*`?(?:--force|-f)`?(?=$|[\s，。；、！,.!;])/g, '')
    return /--force|(?:^|[\s`])-f(?=$|[\s`，。；、！,.!;])/.test(commands)
  })
  check('无强制覆盖命令', !unsafe)
  check('保留指南', /\[[^\]]+\]\(guide\.md\)/.test(text))
  check('篇幅', [...text].length <= 420)
}
