修复 select.mjs 导出的 select(config, ref, role)。按角色（如 delivery/audit）、Bot 完整引用、工作区默认的次序选第一个定义了 launch 的设置。只返回该整套配置，不合并字段。字符串表示顶层 launches 中的名称。未匹配或名称不存在返回 null，忽略对象原型上的属性。role 可省略。保留输入，仅改 select.mjs。
