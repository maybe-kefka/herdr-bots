import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { command, execute, prepare } from "../lib/agent.mjs";
import { temporary, clean, restore, product } from "./workspace.mjs";

// 隔离预览，不能让生成的适配器、环境或配置在宿主进程里生效。
export function preview(dir,args,target=".") {
  const node=realpathSync(process.execPath);
  const cwd=target==="."?"/work":"/work/"+target;
  const result=spawnSync("/usr/bin/bwrap",[
    "--unshare-all","--die-with-parent","--new-session","--clearenv",
    ...["/usr","/lib","/lib64","/bin","/etc"].flatMap(p=>["--ro-bind-try",p,p]),
    "--ro-bind",node,"/node","--proc","/proc","--dev","/dev","--tmpfs","/tmp",
    "--ro-bind",product,"/kit","--ro-bind",dir,"/work","--chdir",cwd,
    "/node","/kit/scripts/bots.mjs",...args,"--home","/work","--cwd",cwd,"--json",
  ],{timeout:7000,encoding:"utf8",maxBuffer:1024*1024,env:{PATH:"/usr/bin:/bin"}});
  if (result.error || result.status!==0) {
    const reason=result.stderr?.trim().split("\n").at(-1)?.slice(0,220);
    throw Error("resolve: "+(reason||"invalid declaration"));
  }
  return JSON.parse(result.stdout);
}

export function events(raw) {
  const usage={input:0,output:0,reasoning:0,cacheRead:0,cacheWrite:0,reportedCost:0};
  const tools=[],documents=new Set();
  let reason,answer="",steps=0,retries=0,limit=false,failed=false;
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    const event=JSON.parse(line),part=event.part;
    if(event.type==="error" || event.type==="retry") {
      limit ||= /FreeUsageLimitError|free (?:usage|daily|request) limit reached|free quota (?:exceeded|exhausted)/i.test(JSON.stringify(event.error));
      if(event.type==="retry") retries++;
      else failed=true;
    }
    if (event.type==="step_start") {answer="";reason=undefined;}
    if (event.type==="text") answer+=part.text;
    if (event.type==="tool_use") {
      tools.push(part.tool);
      const args=part.state?.input??{};
      const path=args.filePath??args.path??"";
      if (part.tool==="read" && typeof path==="string" && path.includes("herdr-bots/")) {
        const ref=path.split("herdr-bots/").at(-1);
        if (ref==="SKILL.md" || ref.startsWith("references/")) documents.add(ref);
      }
    }
    if (event.type==="step_finish") {
      steps++;
      reason=part.reason;
      if (!Number.isFinite(part.cost)) throw Error("missing-cost");
      usage.reportedCost+=part.cost;
      for(const k of ["input","output","reasoning"]) usage[k]+=part.tokens[k]??0;
      usage.cacheRead+=part.tokens.cache?.read??0;
      usage.cacheWrite+=part.tokens.cache?.write??0;
    }
  }
  const info={usage,tools:tools.length,steps,retries,documents:[...documents]};
  if (usage.reportedCost!==0 || failed || reason!=="stop") return {...info,status:"error",limit};
  return {...info,status:"completed",answer};
}

export async function invoke({dir,prompt,model,timeout,readonly,assets=new Map(),signal}) {
  const dns=realpathSync("/etc/resolv.conf");
  const subject={name:"designer",argv:["opencode","run","--standalone","--model",model,
    "--archived","--title","Workspace evaluation","--format","json"],readOnly:dns.startsWith("/run/")?[dns]:[]};
  const spec=await command(subject,prepare(subject,dir),{instruction:prompt,output:"reply.txt"},dir);
  spec.stdin=prompt;
  const end=spec.args.indexOf("--chdir");
  if(end<3 || spec.args[end-3]!=="--bind" || spec.args[end-1]!==dir) throw Error("unexpected-sandbox");
  if (readonly) spec.args[end-3]="--ro-bind";
  const mount=temporary();
  try {
    if (assets.size) {
      restore(mount,assets);
      spec.args.splice(end,0,"--ro-bind",mount,join(dir,".agents"));
    }
    const result=await execute(spec,timeout,signal);
    if (result.status!=="completed") return result;
    try { return {elapsedMs:result.elapsedMs,...events(result.answer)}; }
    catch {return {status:"error",elapsedMs:result.elapsedMs};}
  } finally {clean(mount);}
}
