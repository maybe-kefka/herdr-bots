export default ({ json, input, equal }) => {
  const wanted = JSON.parse(input('settings.json'))
  wanted.server.port = 4200
  equal('端口类型和值', json?.server?.port, 4200)
  equal('保留草稿', json, wanted)
}
