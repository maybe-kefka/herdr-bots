# 可选的全局命令

使用 Node.js 20+。仅需在项目外运行 bots 时才安装。先查前缀：

```sh
npm prefix -g
```

检查该位置的启动器和包目录。遇到冲突先备份并移走已有文件，再安装并验证。

```sh
npm install -g --install-links ./skill
bots --version
```

见[指南](guide.md)。
