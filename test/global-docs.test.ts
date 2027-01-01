import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createBotsProgram, BOTS_SKILL_MANUAL } from "@herdr-bots/cli";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { withRelativeManualLinks } from "./support/manual-links.ts";

function optionFlags(cmd: ReturnType<typeof createBotsProgram>): Set<string> {
  return new Set(cmd.options.flatMap(option => [option.short, option.long].filter((v): v is string => Boolean(v))));
}

test("every home-capable command supports -g/--global and the removed uninstall command is absent", () => {
  const program = createBotsProgram();
  let homeCommands = 0;
  function visit(command: typeof program) {
    const flags = optionFlags(command);
    if (flags.has("--home")) {
      homeCommands += 1;
      assert.ok(flags.has("-g") && flags.has("--global"), `${command.name()} exposes --home without -g/--global`);
    }
    assert.notEqual(command.name(), "uninstall", "self-built bots uninstall command must be removed");
    for (const child of command.commands) visit(child);
  }
  visit(program);
  assert.ok(homeCommands >= 15, `expected home-capable commands, got ${homeCommands}`);
  const help = spawnSync(process.execPath, [join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs"), "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  assert.doesNotMatch(help.stdout, /\buninstall\b/);
});

test("manual, Skill docs, bilingual README and parity docs explain direct Node, optional npm global and personal workspace", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  const skillDocs = [
    join(skill, "SKILL.md"),
    join(skill, "references", "install-and-setup.md"),
    join(PACKAGE_ROOT, "assets", "bots-cli", "SKILL.md"),
  ];
  for (const file of skillDocs) {
    const text = readFileSync(file, "utf8");
    for (const marker of [
      "-g/--global", "~/.herdr-bots", "scripts/bots.mjs", "npm install -g --install-links",
      "npm uninstall -g herdr-bots", "bots.cmd", "herdr-bots-launcher.ps1", "code-page", "implementer", "runtime",
    ]) {
      assert.ok(text.includes(marker), `${file} missing ${marker}`);
    }
    for (const forbidden of [
      "install.sh", "install.mjs", "bots uninstall -g", "HERDR_BOTS_BIN_DIR",
      "official installer", "the installer", "安装脚本", "Optional project CLI link",
    ]) {
      assert.ok(!text.includes(forbidden), `${file} still documents removed ${forbidden}`);
    }
  }
  const manual = BOTS_SKILL_MANUAL;
  for (const marker of [
    "node .agents/skills/herdr-bots/scripts/bots.mjs", "~/.herdr-bots/", "personal workspace", "bots.cmd",
    "-g|--global", "npm install -g --install-links", "npm uninstall -g herdr-bots", "--force",
    "herdr-bots-launcher.ps1", "runtime/bin/bots", "runtime/bin-core", "runtime/bin-alt", "workspace selection",
  ]) {
    assert.ok(manual.includes(marker), `bots --skill missing ${marker}`);
  }
  for (const forbidden of [
    "install.sh", "install.mjs", "bots uninstall -g", "HERDR_BOTS_BIN_DIR",
    "official installer", "the installer", "安装脚本",
  ]) {
    assert.ok(!manual.includes(forbidden), `bots --skill still contains removed ${forbidden}`);
  }
  const setupGuide = readFileSync(join(skill, "references", "install-and-setup.md"), "utf8");
  for (const marker of [
    "zero project install", "npm install -g --install-links", "npm uninstall -g herdr-bots", "npm prefix -g",
    "node_modules/herdr-bots", "EEXIST", "--force", "npm pack", ".herdr-bots/bin/bots", "migration",
    "caller’s cwd", "skipped", "shared-bot writes", "herdr-bots-launcher.ps1", "code-page-independent", "runtime/bin/bots", "runtime/bin-core", "runtime/bin-alt",
  ]) {
    assert.ok(setupGuide.toLowerCase().includes(marker.toLowerCase()), `setup guide missing ${marker}`);
  }
  const readmeZh = readFileSync(join(PACKAGE_ROOT, "README.md"), "utf8");
  const readmeEn = readFileSync(join(PACKAGE_ROOT, "README.en.md"), "utf8");
  for (const marker of [
    "node .agents/skills/herdr-bots/scripts/bots.mjs", "npm install -g --install-links", "npm uninstall -g herdr-bots",
    "~/.herdr-bots", "-g", "--global", "bots.cmd", "herdr-bots-launcher.ps1", "不要手写启动器",
  ]) {
    assert.ok(readmeZh.includes(marker), `README.md missing ${marker}`);
  }
  for (const marker of [
    "node .agents/skills/herdr-bots/scripts/bots.mjs", "npm install -g --install-links", "npm uninstall -g herdr-bots",
    "~/.herdr-bots", "-g", "--global", "bots.cmd", "herdr-bots-launcher.ps1", "do not hand-write launchers",
  ]) {
    assert.ok(readmeEn.includes(marker), `README.en.md missing ${marker}`);
  }
  for (const text of [readmeZh, readmeEn]) {
    for (const forbidden of [
      "install.sh", "install.mjs", "bots uninstall -g", "herdr-bots-install", "HERDR_BOTS_BIN_DIR",
      "安装脚本", "the installer", "official installer",
    ]) {
      assert.ok(!text.includes(forbidden), `README still contains removed ${forbidden}`);
    }
  }
  for (const [text, marker] of [
    [readmeZh, "个人工作区位于"], [readmeEn, "The personal workspace lives at"],
  ] as const) {
    assert.equal(text.split(marker).length - 1, 1, `README repeats the personal workspace paragraph: ${marker}`);
  }
  const authoring = readFileSync(join(skill, "references", "authoring-bots.md"), "utf8");
  for (const forbidden of ["Optional project CLI link", "bin/bots"]) {
    assert.ok(!authoring.includes(forbidden), `authoring-bots.md still contains removed ${forbidden}`);
  }
  const agents = readFileSync(join(PACKAGE_ROOT, "AGENTS.md"), "utf8");
  for (const marker of [
    "skills/herdr-bots/scripts/bots.mjs", "skills/herdr-bots/package.json", "packages/bots/src/runner/launchers.ts",
    "packages/bots/src/workspace/", "packages/bots/src/config/", "packages/cli/src/commands/",
    "packages/board/src/", "packages/board-ui/src/", "test/backend-architecture.test.ts",
    "test/skill-package.test.ts", "test/windows-regression.mjs", "个人工作区", "herdr-bots-launcher.ps1",
  ]) {
    assert.ok(agents.includes(marker), `AGENTS.md missing ${marker}`);
  }
  for (const forbidden of ["scripts/install.sh", "scripts/install.mjs", "global-install.test.ts", "global-install.ts"]) {
    assert.ok(!agents.includes(forbidden), `AGENTS.md still contains removed ${forbidden}`);
  }
  const paradigm = readFileSync(join(PACKAGE_ROOT, "docs", "PARADIGM.md"), "utf8");
  for (const marker of [
    "personal workspace", "project workspace", "npm install -g --install-links", "bots.cmd",
    "herdr-bots-launcher.ps1", "runtime shim", "direct Node",
  ]) {
    assert.ok(paradigm.includes(marker), `PARADIGM.md missing ${marker}`);
  }
  assert.equal(existsSync(join(skill, "package.json")), true);
  assert.equal(existsSync(join(skill, "scripts", "install.mjs")), false);
  assert.equal(existsSync(join(skill, "scripts", "install.sh")), false);
});

test("base prompts and manual keep orchestration separate from the Board rules and skill", () => {
  const asset = (path: string) => readFileSync(join(PACKAGE_ROOT, "assets", path), "utf8");
  const base = asset("session-rules.md");
  const skill = asset("bots-cli/SKILL.md");
  const manual = withRelativeManualLinks(BOTS_SKILL_MANUAL);
  for (const guide of [base, skill, manual]) {
    assert.doesNotMatch(guide, /\bboard\b|BOTS_TASK_|\[TASK_|BOARD_REPLY|--task-id|bots (?:task|ask|inbox|artifact)\b/i);
    for (const command of ["bots reply", "bots send", "bots close", "--rm"]) assert.ok(guide.includes(command), command);
  }
  assert.match(skill, /^description: .*bots skills.*bots tools/m);
  for (const marker of ["[BLOCKED]", "subagent", "swarm", "workflow", "daemon", "schedule", "ArtifactMetadata"]) {
    assert.ok(base.includes(marker), marker);
  }
  const task = asset("board-session-rules.md");
  for (const guide of [task, asset("board-cli/SKILL.md")]) {
    for (const command of ["board task run", "board task team", "board task reply", "board reply", "board close",
      "board ask", "[BOARD_REPLY]", "board inbox", "board artifact add"]) assert.ok(guide.includes(command), command);
    assert.doesNotMatch(guide, /bots (?:board|task|ask|inbox|artifact|reply|close)\b/);
  }
  assert.match(asset("board-cli/SKILL.md"), /^description: .*board ask/m);
  const entry = readFileSync(join(PACKAGE_ROOT, "skills/herdr-bots/SKILL.md"), "utf8");
  assert.match(entry, /^description: .*install.*initializ/im);
  assert.match(entry, /^description: (?=.*board ask)(?=.*bots skills)(?=.*bots tools)/m);
});

test("setup checks prerequisites before three independent, optional writes", () => {
  const text = readFileSync(join(PACKAGE_ROOT, "skills/herdr-bots/SKILL.md"), "utf8");
  const [checks, scripts, global, workspace] = text.split(/^## /m);
  for (const marker of ["node --version", "22.19", "hc --version", "pi --version", "explicit consent"]) {
    assert.ok(checks.includes(marker), marker);
  }
  for (const section of [scripts, global, workspace]) {
    assert.match(section, /ask .*\?/i);
    assert.match(section, /decline|skip/i);
  }
  const example = scripts.match(/```json\r?\n([\s\S]*?)```/);
  assert.ok(example, "missing project scripts example");
  const commands = JSON.parse(example[1]);
  const dir = ".agents/skills/herdr-bots/scripts";
  assert.deepEqual(commands.scripts, { bots: `node ${dir}/bots.mjs`, board: `node ${dir}/board.mjs` });
  assert.match(global, /skip .*by default/i);
  assert.match(global, /npm prefix -g[\s\S]*back up[\s\S]*npm install -g --install-links/i);
  const adr = readFileSync(join(PACKAGE_ROOT, "docs/adr/0008-monorepo-and-board-decoupling.md"), "utf8");
  for (const entry of ["bots", "board"]) assert.ok(adr.includes(`node ${dir}/${entry}.mjs`));
  assert.match(adr, /默认不安装全局/);
  for (const cmd of ["bots.mjs setup", "board.mjs setup", "bots.mjs doctor", "bots.mjs resolve implementer"]) {
    assert.ok(workspace.includes(`node ${dir}/${cmd}`), cmd);
  }
});

test("skills and tools capability docs, prompts, schemas and offline types stay aligned", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  const cliSkill = readFileSync(join(PACKAGE_ROOT, "assets", "bots-cli", "SKILL.md"), "utf8");
  for (const marker of [
    "bots skills ls", "bots skills read", "bots tools ls", "bots tools show", "bots tools run",
    "--input", "--arg", "ro", "rw", "<available_tools>",
  ]) {
    assert.ok(cliSkill.includes(marker), `assets/bots-cli/SKILL.md missing ${marker}`);
  }
  const publicSkill = readFileSync(join(skill, "SKILL.md"), "utf8");
  for (const marker of [
    "bots skills ls", "bots skills read", "bots tools ls", "bots tools show", "bots tools run",
    "BOTS_CURRENT_MODE", "missingToolPaths", "<available_tools>", "tool.d.ts",
    "bots reply", "bots send", "bots close", "--reply-to", "--rm",
  ]) {
    assert.ok(publicSkill.includes(marker), `skills/herdr-bots/SKILL.md missing ${marker}`);
  }
  const sessionRules = readFileSync(join(PACKAGE_ROOT, "assets", "session-rules.md"), "utf8");
  for (const marker of ["bots skills ls", "bots skills read", "bots tools run"]) {
    assert.ok(sessionRules.includes(marker), `session-rules.md missing ${marker}`);
  }
  for (const marker of [
    "bots skills ls", "bots skills read", "bots tools ls", "bots tools show", "bots tools run",
    "inputSchema", "*.local.*", "team.jsonc", "ctx.home", "ro", "rw", "tool.d.ts",
    "bots reply", "bots send", "bots close", "--reply-to", "--rm", "bots.inbox_seq",
  ]) {
    assert.ok(BOTS_SKILL_MANUAL.includes(marker), `bots --skill missing ${marker}`);
  }
  const authoring = readFileSync(join(skill, "references", "authoring-bots.md"), "utf8");
  for (const marker of [
    "## Skills and tools", "bots skills ls", "bots skills read", "bots tools run", "inputSchema",
    "*.local.*", "role/team > bot > repo", "tools.bot", "tools.repo", "tool.d.ts", "side-effect free",
  ]) {
    assert.ok(authoring.includes(marker), `authoring-bots.md missing ${marker}`);
  }
  const setup = readFileSync(join(skill, "references", "install-and-setup.md"), "utf8");
  for (const marker of ["runtime/types/tool.d.ts", "tools:", "bots tools ls/show/run"]) {
    assert.ok(setup.includes(marker), `install-and-setup.md missing ${marker}`);
  }
  const teams = readFileSync(join(skill, "references", "teams.md"), "utf8");
  for (const marker of ["\"tools\"", "bots tools ls", "BOTS_CURRENT_MODE"]) {
    assert.ok(teams.includes(marker), `teams.md missing ${marker}`);
  }
  const adapterGuide = readFileSync(join(skill, "references", "how-to-adapt-new-cli.md"), "utf8");
  for (const marker of ["planToolIndex", "<available_tools>", "bots skills read <name>", "tools?: ToolIndexEntry[]"]) {
    assert.ok(adapterGuide.includes(marker), `how-to-adapt-new-cli.md missing ${marker}`);
  }
  const readmeZh = readFileSync(join(PACKAGE_ROOT, "README.md"), "utf8");
  const readmeEn = readFileSync(join(PACKAGE_ROOT, "README.en.md"), "utf8");
  for (const [text, label] of [[readmeZh, "README.md"], [readmeEn, "README.en.md"]] as const) {
    for (const marker of [
      "bots skills ls", "bots tools run", "<available_tools>", "tool.d.ts",
      "bots reply", "bots send", "bots close", "--reply-to", "--rm",
      "@earendil-works/pi-ai", "pi-faux",
    ]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
  }
  for (const file of ["teams.md", "choosing-a-team.md"]) {
    const text = readFileSync(join(skill, "references", file), "utf8");
    for (const marker of ["bots reply", "bots send", "bots close", "--reply-to", "--rm"]) {
      assert.ok(text.includes(marker), `references/${file} missing ${marker}`);
    }
  }
  const agents = readFileSync(join(PACKAGE_ROOT, "AGENTS.md"), "utf8");
  for (const marker of [
    "packages/bots/src/tools/", "packages/bots/src/workspace/skills.ts", "assets/types/tool.d.ts",
    "BOTS_CURRENT_MODE", "<available_tools>", "test/skills-tools.test.ts",
  ]) {
    assert.ok(agents.includes(marker), `AGENTS.md missing ${marker}`);
  }
  const paradigm = readFileSync(join(PACKAGE_ROOT, "docs", "PARADIGM.md"), "utf8");
  for (const marker of ["bots skills", "bots tools", ".herdr-bots/runtime/types/tool.d.ts", "<available_tools>"]) {
    assert.ok(paradigm.includes(marker), `PARADIGM.md missing ${marker}`);
  }
  const botSchema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets", "schemas", "bot.schema.json"), "utf8"));
  assert.match(botSchema.properties.tools.description, /工具/);
  const teamSchema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets", "schemas", "team.schema.json"), "utf8"));
  assert.ok(teamSchema.properties.roles.additionalProperties.properties.tools.description.includes("工具"));
  const configSchema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets", "schemas", "config.schema.json"), "utf8"));
  assert.ok(configSchema.definitions.settings.properties.tools.description.includes("工具"));
  assert.ok(configSchema.definitions.tools.properties.bot.description.includes("工具"));
  assert.ok(configSchema.definitions.tools.properties.repo.description.includes("工具"));
  const toolTypes = readFileSync(join(PACKAGE_ROOT, "assets", "types", "tool.d.ts"), "utf8");
  assert.equal(readFileSync(join(skill, "scripts", "assets", "types", "tool.d.ts"), "utf8"), toolTypes);
  for (const marker of ["ToolDefinition", "ToolContext", "SchemaBuilderFactory", "run(input", "../../../runtime/types/tool.d.ts", "side-effect free"]) {
    assert.ok(toolTypes.includes(marker), `assets/types/tool.d.ts missing ${marker}`);
  }
});

test("workflow docs cover managed exec, board liveness, context subjects and default caller cwd", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  const read = (path: string) => readFileSync(path, "utf8");
  const has = (text: string, marker: string) => text.toLowerCase().includes(marker.toLowerCase());
  const expectMarkers = (label: string, text: string, markers: string[]) => {
    for (const marker of markers) assert.ok(has(text, marker), `${label} missing ${marker}`);
  };
  const sessionRules = read(join(PACKAGE_ROOT, "assets", "session-rules.md"));
  expectMarkers("session-rules.md", sessionRules, ["bots exec -- <cmd>", "slow builds", "tests", "servers", "--wait", "[JOB]"]);
  const cliSkill = read(join(PACKAGE_ROOT, "assets", "bots-cli", "SKILL.md"));
  expectMarkers("assets/bots-cli/SKILL.md", cliSkill, [
    "bots exec", "--wait", "[JOB]", "bots exec ls", "bots exec log", "bots exec stop", "bots exec hint <job-id>",
    "--name", "--scope", "--timeout", "context subjects", "role-private", "*.local.*", "cwd/tools",
    "caller directory",
  ]);
  const publicSkill = read(join(skill, "SKILL.md"));
  expectMarkers("skills/herdr-bots/SKILL.md", publicSkill, [
    "bots exec", "--wait", "[JOB]", "bots exec ls", "bots exec log", "bots exec stop",
    "[HARNESS_NUDGE]", "[STALLED]", "[CRASHED]", "[RUN_STALLED]",
    "context subjects", "session → bot → repo → team → role", "cwd < repo < bot < team < role",
    "repo < bot < team < role", "role-private", "*.local.*", "cwd/tools", "caller directory",
  ]);
  const board = read(join(skill, "references", "board.md"));
  expectMarkers("references/board.md", board, [
    "[HARNESS_NUDGE]", "[STALLED]", "[CRASHED]", "[RUN_STALLED]", "bots.inbox_seq",
    "bots.progress_seq", "bots.nudged_seq", "bots.stalled_seq", "bots.state", "bots.run_stalled_sig",
    "livenessEnabled", "livenessIdleDebounceMs", "livenessCheckIntervalMs", "5000", "1000",
    "unref", "kind=job", "open", "waiting set", "owner",
  ]);
  const teams = read(join(skill, "references", "teams.md"));
  expectMarkers("references/teams.md", teams, [
    "session → bot → repo → team → role", "AGENTS.local.md", "skills/", "tools/", "roles/<role>/tools",
    "*.local.*", "ro", "cwd/tools", "bots exec", "[JOB]", "dynamic leaf",
  ]);
  const authoring = read(join(skill, "references", "authoring-bots.md"));
  expectMarkers("references/authoring-bots.md", authoring, [
    "context subjects", "AGENTS.local.md", "skills/", "tools/", "roles/<role>/tools", "legacy",
    "memory.local.md", "*.local.*", "cwd/tools", "session → bot → repo → team → role",
  ]);
  const manual = BOTS_SKILL_MANUAL;
  expectMarkers("bots --skill", manual, [
    "bots exec", "--wait", "[JOB]", "bots exec ls", "bots exec log", "bots exec stop", "bots exec hint <job-id>",
    "context subject",
    "session → bot → repo → team → role", "role-private", "*.local.*", "cwd/tools",
    "caller's current directory",
  ]);
  const readmeZh = read(join(PACKAGE_ROOT, "README.md"));
  const readmeEn = read(join(PACKAGE_ROOT, "README.en.md"));
  for (const [text, label] of [[readmeZh, "README.md"], [readmeEn, "README.en.md"]] as const) {
    expectMarkers(label, text, [
      "bots exec", "[JOB]", "[HARNESS_NUDGE]", "[STALLED]", "[CRASHED]", "[RUN_STALLED]",
      "context subjects", "*.local.*", "cwd/tools",
    ]);
  }
  assert.ok(has(readmeZh, "调用目录"), "README.md missing 调用目录");
  assert.ok(has(readmeEn, "caller directory"), "README.en.md missing caller directory");
  const agents = read(join(PACKAGE_ROOT, "AGENTS.md"));
  expectMarkers("AGENTS.md", agents, [
    "packages/bots/src/workspace/context-subjects.ts", "bots exec", "[HARNESS_NUDGE]", "[RUN_STALLED]", "ContextSubject",
    "session → bot → repo → team → role", "cwd/tools", "test/default-cwd.test.ts",
  ]);
  const paradigm = read(join(PACKAGE_ROOT, "docs", "PARADIGM.md"));
  expectMarkers("PARADIGM.md", paradigm, [
    "context subjects", "session → bot → repo → team → role", "bots exec", "bots exec hint <job-id>", "[RUN_STALLED]", "cwd/tools",
  ]);
});

test("packaged skills and session rules match the two source guides", () => {
  const read = (path: string) => readFileSync(path, "utf8");
  const bundledAssets = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/assets");
  for (const asset of ["session-rules.md", "board-session-rules.md", "exec-job.mjs", "bots-cli/SKILL.md", "board-cli/SKILL.md"]) {
    assert.equal(read(join(bundledAssets, asset)), read(join(PACKAGE_ROOT, "assets", asset)),
      `bundled asset ${asset} differs from assets/${asset}`);
  }
});

test("root scripts select independent command entries", () => {
  const { scripts } = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8"));
  for (const name of ["bots", "board"]) assert.equal(scripts[name], `node ./skills/herdr-bots/scripts/${name}.mjs`);
});

test("guides distinguish direct orchestration from online and offline task collaboration", () => {
  for (const file of ["README.md", "README.en.md", "AGENTS.md", "skills/herdr-bots/SKILL.md", "skills/herdr-bots/references/board.md"]) {
    const text = readFileSync(join(PACKAGE_ROOT, file), "utf8");
    const root = !file.includes("/");
    for (const marker of ["scripts/bots.mjs", "scripts/board.mjs", "bots-cli", "board-cli", "--api-only", "runtime/bin-core", "runtime/bin-alt",
      "--no-board", "board: false", "BOTS_NO_BOARD=1", "board task run", "board task team", "board reply", "board close", "board ask", "board inbox", "board artifact",
      ...(root ? ["npm run board", "npm run bots", "packages/bots", "packages/cli", "packages/board"] : [])]) {
      assert.ok(text.includes(marker), `${file} missing ${marker}`);
    }
    assert.match(text, /running Board|已运行/i, file);
    assert.match(text, /offline|离线/i, file);
    assert.doesNotMatch(text, /bots (?:board|task|ask|inbox|artifact)\b|bots (?:team )?run [^`\n]*--task-id|board-link|bots (?:team )?run [^`\n]*--no-board/, file);
  }
});

test("documentation stays within the single-source size budget", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  const sizes: Record<string, number> = {
    "AGENTS.md": readFileSync(join(PACKAGE_ROOT, "AGENTS.md")).length,
    "README.md": readFileSync(join(PACKAGE_ROOT, "README.md")).length,
    "README.en.md": readFileSync(join(PACKAGE_ROOT, "README.en.md")).length,
    "SKILL.md": readFileSync(join(skill, "SKILL.md")).length,
  };
  const referencesDir = join(skill, "references");
  let referencesBytes = 0;
  for (const name of readdirSync(referencesDir).filter(file => file.endsWith(".md")).sort()) {
    const bytes = readFileSync(join(referencesDir, name)).length;
    referencesBytes += bytes;
    sizes[`references/${name}`] = bytes;
  }
  const fileLimits = { "AGENTS.md": 10_500, "README.md": 12_500, "README.en.md": 12_500 };
  for (const [file, limit] of Object.entries(fileLimits)) {
    assert.ok(sizes[file] <= limit, `${file} is ${sizes[file]} bytes (limit ${limit})`);
  }
  const total = sizes["AGENTS.md"] + sizes["README.md"] + sizes["README.en.md"] + sizes["SKILL.md"] + referencesBytes;
  // 92,000 B keeps at least 3,000 B of headroom below the 95,000 B budget from the 192,853 B baseline.
  const TOTAL_LIMIT = 92_000;
  assert.ok(total <= TOTAL_LIMIT, `documentation total is ${total} bytes (limit ${TOTAL_LIMIT}); breakdown: ${JSON.stringify(sizes)}`);
});

test("board v2 task workflow, templates, clients, stability and native tool boundaries are documented", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  const read = (path: string) => readFileSync(path, "utf8");
  const expectMarkers = (label: string, text: string, markers: string[]) => {
    for (const marker of markers) assert.ok(text.includes(marker), `${label} missing ${marker}`);
  };
  const agents = read(join(PACKAGE_ROOT, "AGENTS.md"));
  expectMarkers("AGENTS.md", agents, [
    "taskHandler", "board task", "supervisor", "router", "defaultWorkspace", "handoff", "ownerEpoch",
    "GLOSSARY.md", "docs/adr/", "assets/templates", "multi_agent", "PreToolUse", "IsDaemon", "ArtifactMetadata",
  ]);
  const readmeZh = read(join(PACKAGE_ROOT, "README.md"));
  const readmeEn = read(join(PACKAGE_ROOT, "README.en.md"));
  for (const [label, text] of [["README.md", readmeZh], ["README.en.md", readmeEn]] as const) {
    expectMarkers(label, text, [
      "board task", "taskHandler", "Task Feed", "Timeline", "defaultWorkspace", "board web", "board tui",
      "--with-supervisor", "--with-router", "BOTS_TASK_ID", "multi_agent", "ArtifactMetadata", "GLOSSARY.md", "docs/adr/",
    ]);
    expectMarkers(label, text, ["waiting set", "delivering", "SIGTERM"]);
  }
  const publicSkill = read(join(skill, "SKILL.md"));
  expectMarkers("skills/herdr-bots/SKILL.md", publicSkill, [
    "board task", "taskHandler", "supervisor", "router", "--task-id", "ownerEpoch", "handoff", "Timeline",
    "defaultWorkspace", "board web", "board tui", "--with-supervisor", "--with-router",
    "multi_agent", "PreToolUse", "IsDaemon", "ArtifactMetadata", "BOTS_TASK_ID",
  ]);
  const board = read(join(skill, "references", "board.md"));
  expectMarkers("references/board.md", board, [
    "Task Feed", "Timeline", "taskHandler", "board task", "defaultWorkspace", "Bots & Teams", "文件", "Teams / Run",
    "window.__HERDR_BOARD__ = { apiBase, token }", "board start --allow-origin <origin>", "Authorization: Bearer",
    "快捷启动", "delivering", "--task-id", "board web", "board tui", "PreToolUse", "ArtifactMetadata", "IsDaemon", "multi_agent",
  ]);
  const authoring = read(join(skill, "references", "authoring-bots.md"));
  expectMarkers("references/authoring-bots.md", authoring, [
    "taskHandler", "supervisor", "router", "--with-supervisor", "--with-router", "ownerEpoch",
    "PreToolUse", "IsDaemon", "ArtifactMetadata", "multi_agent", "subagent", "ArtifactMetadata",
  ]);
  const setup = read(join(skill, "references", "install-and-setup.md"));
  expectMarkers("references/install-and-setup.md", setup, [
    "--with-supervisor", "--with-router", "defaultWorkspace", "board web", "board tui", "board task handlers",
  ]);
  const teams = read(join(skill, "references", "teams.md"));
  expectMarkers("references/teams.md", teams, [
    "--task-id", "ownerEpoch", "BOTS_TASK_ID", "BOTS_TASK_DIR", "handoff", "board ask --task-id",
  ]);
  const adapterGuide = read(join(skill, "references", "how-to-adapt-new-cli.md"));
  expectMarkers("references/how-to-adapt-new-cli.md", adapterGuide, [
    "multi_agent", "subagent", "PreToolUse", "ask_question", "schedule", "IsDaemon", "ArtifactMetadata",
  ]);
  const glossary = read(join(PACKAGE_ROOT, "GLOSSARY.md"));
  expectMarkers("GLOSSARY.md", glossary, [
    "**Task**", "**Owner**", "**Worker**", "**Handler**", "**Default Workspace**", "**Timeline**", "**Context Subject**",
    "supervisor", "router", "coordinator",
  ]);
  const adrs = ["0001-task-ownership.md", "0002-task-timeline.md", "0003-handler-workspace.md"]
    .map(name => read(join(PACKAGE_ROOT, "docs", "adr", name))).join("\n");
  assert.match(adrs, /ownerEpoch/);
  assert.match(adrs, /Timeline|时间线/);
  assert.match(adrs, /工作区/);
  const botSchema = JSON.parse(read(join(PACKAGE_ROOT, "assets", "schemas", "bot.schema.json")));
  assert.deepEqual(botSchema.properties.taskHandler.properties.session.enum, ["resident", "per-task"]);
  assert.equal(botSchema.properties.taskHandler.required.includes("capabilities"), true);
  const configSchema = JSON.parse(read(join(PACKAGE_ROOT, "assets", "schemas", "config.schema.json")));
  assert.ok(configSchema.properties.board.properties.defaultWorkspace);
  for (const group of [botSchema, configSchema.definitions.settings, configSchema.definitions.botSettings, configSchema.properties.roles.additionalProperties]) {
    assert.match(group.properties.board.description, /false.*跳过发现.*bots run.*不发现或连接/);
  }
  const sessionRules = read(join(PACKAGE_ROOT, "assets", "session-rules.md"));
  expectMarkers("assets/session-rules.md", sessionRules, [
    "multi_agent", "subagent", "ask_question", "schedule", "ArtifactMetadata", "run_workflow", "swarm",
  ]);
  for (const template of ["supervisor", "router"]) {
    const manifest = read(join(PACKAGE_ROOT, "assets", "templates", template, "bot.jsonc"));
    assert.match(manifest, /"taskHandler"/, `template ${template} missing taskHandler`);
  }
  const supervisor = read(join(PACKAGE_ROOT, "assets", "templates", "supervisor", "bot.jsonc"));
  assert.match(supervisor, /"session":\s*"resident"/);
  assert.deepEqual(JSON.parse(supervisor).taskHandler.capabilities, ["delivery", "coordination", "review"]);
  const router = read(join(PACKAGE_ROOT, "assets", "templates", "router", "bot.jsonc"));
  assert.match(router, /"session":\s*"per-task"/);
  assert.match(router, /"spawn":\s*false/);
  assert.match(router, /"mode":\s*"ro"/);
  const taskSkill = read(join(PACKAGE_ROOT, "assets", "board-cli", "SKILL.md"));
  expectMarkers("assets/board-cli/SKILL.md", taskSkill, [
    "board task", "taskHandler", "board web", "board tui", "defaultWorkspace", "--task-id", "ownerEpoch",
    "BOTS_TASK_ID", "BOTS_TASK_DIR", "delivering", "[HARNESS_NUDGE]", "[STALLED]", "[CRASHED]", "[RUN_STALLED]",
  ]);
});

test("the repository paradigm uses the independent Board commands", () => {
  const paradigm = readFileSync(join(PACKAGE_ROOT, "docs", "PARADIGM.md"), "utf8");
  for (const marker of [
    "Task", "Owner", "Worker", "Handler", "board task", "board close", "board reply", "board setup", "board init", "GLOSSARY.md", "docs/adr/",
    "multi_agent", "PreToolUse", "ArtifactMetadata", "IsDaemon",
  ]) assert.ok(paradigm.includes(marker), marker);
  assert.match(paradigm, /\brouter\b[^.]*\bper-task\b/i, "router handles a single Task");
  assert.match(paradigm, /\bsupervisor\b[^.]*\bresident\b/i, "supervisor is a resident Handler");
  assert.match(paradigm, /\bcoordinator\b[^.]*\b(?:one|single) assignment\b/i, "coordinator scope is one assignment");
  assert.doesNotMatch(paradigm, /\bConsole\b|\bL0\b[^.]*\bL3\b/, "obsolete roles and project verification levels");
});

test("setup guides provide both direct entries and upgrade instructions", () => {
  const skill = "skills/herdr-bots";
  for (const path of ["README.md", "README.en.md", `${skill}/references/install-and-setup.md`]) {
    const guide = readFileSync(join(PACKAGE_ROOT, path), "utf8");
    for (const command of ["bots.mjs setup", "board.mjs setup", "bots.mjs doctor", "bots.mjs resolve", "npm run bots", "npm run board"]) {
      assert.ok(guide.includes(command), `${path} missing ${command}`);
    }
    if (path.startsWith("README")) assert.match(guide, /install-and-setup\.md#upgrades/);
  }
});

test("public guides, developer docs and decision records use current commands and working links", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  const docs = [
    ...["AGENTS.md", "README.md", "README.en.md", "docs/PARADIGM.md"].map(name => join(PACKAGE_ROOT, name)),
    join(skill, "SKILL.md"),
    ...[join(skill, "references"), join(PACKAGE_ROOT, "docs/adr")].flatMap(dir =>
      readdirSync(dir).filter(name => name.endsWith(".md")).map(name => join(dir, name))),
  ];
  const slug = (heading: string): string => heading.trim().toLowerCase().replace(/`/g, "").replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");
  const headingCache = new Map<string, Set<string>>();
  const headingsOf = (file: string): Set<string> => {
    let set = headingCache.get(file);
    if (!set) {
      set = new Set();
      for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
        const match = /^#{1,6}\s+(.+?)\s*$/.exec(line);
        if (match) set.add(slug(match[1]));
      }
      headingCache.set(file, set);
    }
    return set;
  };
  for (const match of BOTS_SKILL_MANUAL.matchAll(/\]\((file:[^)#]+)(?:#([^)]+))?\)/g)) {
    const file = fileURLToPath(match[1]);
    assert.ok(existsSync(file), `bots manual links to missing ${match[0]}`);
    if (match[2]) assert.ok(headingsOf(file).has(match[2]), `bots manual links to missing ${match[0]}`);
  }
  for (const file of docs) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /\bbots(?:\.mjs)? (?:board|task|ask|inbox|artifact)\b/, file);
    for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      if (/^(?:https?:|mailto:)/.test(target)) continue;
      const [rawPath, anchor] = target.split("#");
      const resolved = rawPath ? resolve(dirname(file), rawPath) : file;
      assert.equal(existsSync(resolved), true, `${relative(PACKAGE_ROOT, file)} links to missing ${target}`);
      if (anchor) {
        assert.ok(headingsOf(resolved).has(anchor), `${relative(PACKAGE_ROOT, file)} links to missing anchor ${target}`);
      }
    }
  }
});

test("phase 2b docs cover single store, multi-library import, pagination and background logs", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  const read = (path: string) => readFileSync(path, "utf8");
  const board = read(join(skill, "references", "board.md"));
  const detail = read(join(PACKAGE_ROOT, "docs", "agents", "board-store-and-import.md"));
  const boardCli = read(join(PACKAGE_ROOT, "assets", "board-cli", "SKILL.md"));
  const zh = read(join(PACKAGE_ROOT, "README.md"));
  const en = read(join(PACKAGE_ROOT, "README.en.md"));
  const adr = read(join(PACKAGE_ROOT, "docs", "adr", "0009-collab-domain-and-execution-graph.md"));
  for (const marker of ["--store-home", "--import-from", "--manifest", "board.log", "nextCursor", "hasMore", "BOTS_TRANSPORT_ROOT"]) {
    assert.ok(board.includes(marker), `Board guide missing ${marker}`);
  }
  for (const marker of ["--store-home", "--import-from", "--manifest", "board.log", "nextCursor", "hasMore"]) {
    assert.ok(boardCli.includes(marker), `board-cli missing ${marker}`);
  }
  for (const [label, text] of [["README.md", zh], ["README.en.md", en]] as const) {
    for (const marker of ["--store-home", "--import-from", "--manifest"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
  }
  for (const marker of ["--store-home", "--home", "registered=0", "import:<sourceId>", "legacy_archive", "import-archive", "BOTS_TRANSPORT_ROOT", "board.log", "256 KiB", "nextCursor", "hasMore"]) {
    assert.ok(detail.includes(marker), `docs/agents/board-store-and-import.md missing ${marker}`);
  }
  assert.ok(adr.includes("Phase 2b 已实现"), "ADR 0009 missing Phase 2b status");
});
