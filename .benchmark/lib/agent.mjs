import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve, sep, parse } from "node:path";
import { performance } from "node:perf_hooks";
import { root, read, digest } from "./grader.mjs";

const repo = dirname(resolve(root));
const cli = join(repo, "skills/herdr-bots/scripts/bots.mjs");
const home = homedir();
const node = realpathSync(process.execPath);
const system = ["/usr", "/bin", "/lib", "/lib64", "/sbin", "/etc"];
const under = (path, parent) => path === parent || path.startsWith(parent + sep);
const sandbox = ["--unshare-all", "--share-net", "--die-with-parent", "--new-session",
  ...system.flatMap(p => ["--ro-bind-try", p, p]),
  "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--dir", home];

export function validate(subject) {
  const { name, bot, argv, skills, passEnv = [], readOnly = [] } = subject;
  const fields = ["name","bot","home","cli","provider","model","thinking","skills","instructions","argv","passEnv","readOnly"];
  const strings = xs => Array.isArray(xs) && xs.every(v => typeof v === "string" && v.length);
  if (Object.keys(subject).some(k => !fields.includes(k)) || !/^[a-z0-9][a-z0-9_.-]{0,63}$/i.test(name ?? "") ||
      !strings(passEnv) || passEnv.some(k => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) || !strings(readOnly))
    throw Error("Invalid subject or unknown field");
  if (argv !== undefined) {
    if (!strings(argv) || !argv.length || fields.slice(1,9).some(f => f in subject))
      throw Error("A command subject requires argv without bot configuration");
  } else if (typeof bot !== "string" || !bot || bot.startsWith("-") ||
      !strings([subject.home,subject.cli,subject.provider,subject.model,subject.thinking].filter(x => x !== undefined)) ||
      (skills !== undefined && skills !== false) || (subject.instructions !== undefined && subject.instructions !== false)) throw Error("Invalid bot or skills setting");
}

function binary(command) {
  const candidates = command.includes("/") ? [resolve(command)] :
    process.env.PATH.split(delimiter).map(dir => join(dir,command));
  const file = candidates.find(x => statSync(x, {throwIfNoEntry:false})?.isFile());
  if (!file) throw Error("Executable unavailable");
  return realpathSync(file);
}

// 用发布版的只读预览取出适配器参数。评测采用单轮打印模式，不投递 hc 任务。
function resolveBot(subject, cwd) {
  const args = [cli, "resolve", subject.bot, "--home", resolve(subject.home ?? repo),
    "--cwd", cwd, "--no-repo", "--ephemeral", "--bg", "--task", "benchmark", "--json"];
  for (const key of ["cli","provider","model","thinking"]) {
    if (subject[key]) args.push("--"+key, subject[key]);
  }
  const result = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 10000, maxBuffer: 4*1024*1024 });
  if (result.status !== 0) throw Error("Bot preview failed. Check bots resolve with the same home and bot.");
  const plan = JSON.parse(result.stdout);
  const cmd = plan.cliCommand;
  const removed = new Set();
  if (subject.instructions === false) {
    cmd.context.promptFiles = cmd.context.promptFiles.filter(p => {
      if (!["bot","bot-memory"].includes(p.layer)) return true;
      removed.add(p.path);
      return false;
    });
  }
  if (subject.skills === false) cmd.context.skillPaths = [];
  if (plan.launch.cli === "pi") {
    const args = [];
    for (let i = 0; i < cmd.args.length; i++) {
      const flag = cmd.args[i];
      if ((flag === "--skill" && subject.skills === false) ||
          (flag === "--append-system-prompt" && removed.has(cmd.args[i+1]))) i++;
      else args.push(flag);
    }
    cmd.args = args;
  }
  if (!["pi","agy"].includes(plan.launch.cli)) throw Error("Use a command subject for other CLIs");
  if (subject.skills !== false && plan.cliCommand.context.missingSkillPaths.length) throw Error("Missing skill paths");
  return plan;
}

// 文件内容决定实验版本。忽略本机私有状态、依赖与引擎缓存。
function skillHash(paths) {
  const entries = [];
  function visit(path, key) {
    if (statSync(path).isDirectory()) {
      for (const item of readdirSync(path,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
        if (item.isSymbolicLink() || [".git","node_modules","bin"].includes(item.name)) continue;
        visit(join(path,item.name),key+"/"+item.name);
      }
    } else if (path.endsWith(".md")) entries.push([key,digest(read(path))]);
  }
  paths.forEach((path,i)=>visit(path,String(i)));
  return digest(JSON.stringify(entries));
}

export function prepare(subject, cwd) {
  validate(subject);
  if (subject.argv) return { info: { name:subject.name, type:"command", fingerprint:digest(JSON.stringify(subject)) } };
  const plan = resolveBot(subject, cwd);
  const { cli, provider, model, thinking } = plan.launch;
  const { promptFiles, skillPaths } = plan.cliCommand.context;
  const info = {
    name:subject.name, type:"bot", bot:subject.bot, cli, provider, model, thinking, mode:plan.mode,
    trust:plan.cliCommand.trust.effective, skills:subject.skills === false ? "off" : "configured",
    instructions:subject.instructions === false ? "off" : "configured",
    promptHash:digest(JSON.stringify(promptFiles.map(p => read(p.path)))),
    skillRoots:skillPaths.length,
    skillHash:subject.skills === false ? null : skillHash(skillPaths),
  };
  return { info, plan };
}

function request(task) {
  if (task.output === "reply.txt") return "Work independently. Keep all files unchanged. Submit only your response.\n\n"+task.instruction;
  const output = task.reply
    ? "只读工作目录。最后一条回复仅输出题目要求的 JSON，无代码围栏，不要写文件。"
    : "在当前工作目录完成修改，最终文件为 "+task.output+"。只修改要求的文件。";
  return task.instruction + "\n" + output + "本次评测独立完成，不委派。最终回复即交付。";
}

// 只读挂载 CLI、指令与选中的技能。编码 CLI 的个人目录用临时写层，退出即丢弃。
export async function command(subject, prepared, task, cwd) {
  const { plan, info } = prepared;
  const mounts = new Set();
  function mount(path) {
    const target = resolve(path);
    const real = realpathSync(target);
    for (const dir of [target,real]) {
      if (dir === parse(dir).root || under(resolve(root),dir) || under(dir,resolve(root))) throw Error("Benchmark files cannot be mounted");
      if (!system.some(s=>under(dir,s))) mounts.add(dir);
    }
  }
  const env = { TERM:"dumb", NO_COLOR:"1", HOME:home, PATH:dirname(node)+":/usr/bin:/bin", LANG:"C.UTF-8" };
  for (const key of subject.passEnv ?? []) {
    if (/^(?:HOME|PATH|BOTS_.*|HC_.*|HERDR_BOTS_.*|NODE_.*|LD_.*)$/.test(key) || process.env[key] === undefined)
      throw Error("Reserved or missing passEnv variable");
    env[key] = process.env[key];
  }
  const flags = [...sandbox];
  mount(node);
  for (const path of subject.readOnly ?? []) mount(path);
  let prompt = request(task);
  let exe, args;
  if (plan) {
    const cmd = plan.cliCommand;
    exe = binary(cmd.cmd);
    args = [...cmd.args];
    const state = join(home, info.cli === "pi" ? ".pi" : ".gemini");
    if (existsSync(state)) flags.push("--overlay-src", realpathSync(state), "--tmp-overlay", state);
    if (plan.launch.envSource) {
      const { launchEnvironment } = await import("../../dist/config/launch-env.js");
      Object.assign(env, launchEnvironment(plan.launch.envSource, {}));
    }
    const skills = cmd.context.skillPaths;
    for (const path of skills) mount(path);
    for (const p of cmd.context.promptFiles) mount(p.path);
    if (info.cli === "pi") {
      args.push("--mode","json","--print");
    } else {
      // AGY 的 --add-dir 仅授予路径访问，指令内容需随首条任务提供。
      flags.push("--dir", plan.bot.dir);
      prompt = [...cmd.context.promptFiles.map(p=>read(p.path)), ...skills.map(p=>"Skills: "+p), prompt].join("\n\n");
      if (!args.includes("--no-server")) args.push("--no-server");
      args.push("--print",prompt);
    }
  } else {
    exe = binary(subject.argv[0]);
    args = subject.argv.slice(1);
  }
  const modules = exe.indexOf("/node_modules/");
  mount(modules > 0 ? exe.slice(0,modules)+"/node_modules" : exe);
  const sorted = [...mounts].sort((a,b)=>a.length-b.length);
  for (const path of sorted) {
    if (!sorted.some(other => other !== path && under(path,other))) flags.push("--ro-bind", path, path);
  }
  flags.push("--bind",cwd,cwd,"--chdir",cwd,"--",exe,...args);
  return { args:flags, env, stdin: info.cli === "agy" ? "" : prompt, pi: info.cli === "pi" };
}

export function piOutput(raw) {
  const usage = {};
  let answer, tools = 0, model, reason;
  for (const line of raw.trim().split("\n")) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event.type === "tool_execution_start") tools++;
    const msg = event.message;
    if (event.type !== "message_end" || msg?.role !== "assistant") continue;
    if (["error","aborted"].includes(msg.stopReason)) return { status:"error" };
    reason = msg.stopReason;
    model = msg.model;
    answer = msg.content.filter(x=>x.type==="text").map(x=>x.text).join("");
    for (const key of ["input","output","cacheRead","cacheWrite"]) {
      const n = msg.usage?.[key];
      if (Number.isFinite(n)) usage[key] = (usage[key] ?? 0)+n;
    }
    const cost = msg.usage?.cost?.total;
    if (Number.isFinite(cost)) usage.reportedCost = (usage.reportedCost ?? 0)+cost;
  }
  // 网关在模型索取未注册工具时会返回固定提示，不能作为最终答案判卷。
  if (answer?.trim() === "(The model asked for a tool this session doesn't have.)")
    return {status:"tool-unavailable",usage,tools,observedModel:model};
  return answer === undefined || (reason && reason !== "stop")
    ? {status:"error",usage,tools,observedModel:model}
    : {status:"completed",answer,usage,tools,observedModel:model};
}

// 进程组和 PID 命名空间共同回收超时子进程。原始模型输出只在内存中解析。
export function execute(spec, seconds, signal) {
  return new Promise(resolve => {
    const start = performance.now();
    const child = spawn("/usr/bin/bwrap", spec.args, { detached:true, env:spec.env, stdio:["pipe","pipe","pipe"] });
    const chunks = [];
    let bytes = 0, status;
    function stop(reason) {
      status ??= reason;
      if (child.pid) try { process.kill(-child.pid, "SIGKILL"); } catch {}
    }
    const abort = () => stop("interrupted");
    const timer = setTimeout(()=>stop("timeout"), seconds*1000);
    signal?.addEventListener("abort", abort);
    if (signal?.aborted) abort();
    child.on("error", ()=> {status ??= "error";});
    child.stdin.on("error", ()=>{});
    child.stdin.end(spec.stdin);
    child.stderr.resume();
    child.stdout.on("data", chunk => {
      bytes += chunk.length;
      if (bytes > 16*1024*1024) stop("output-limit");
      else chunks.push(chunk);
    });
    child.on("close", code => {
      clearTimeout(timer);
      signal?.removeEventListener("abort",abort);
      const elapsedMs = Math.round(performance.now()-start);
      if (status || code !== 0) return resolve({status:status ?? "error",code,elapsedMs});
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        const result = spec.pi ? piOutput(raw) : {status:"completed",answer:raw};
        resolve({...result,elapsedMs});
      } catch { resolve({status:"error",elapsedMs}); }
    });
  });
}
