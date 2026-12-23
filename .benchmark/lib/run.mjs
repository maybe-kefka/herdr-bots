import { appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { command, execute, prepare } from "./agent.mjs";
import { grade, preflight, root, digest, limit } from "./grader.mjs";
import { report } from "./report.mjs";

export const runs = join(root,"runs");
function scratch(task) {
  const dir = mkdtempSync(join(tmpdir(),"herdr-trial-"));
  try {
    for (const [file,data] of task.initial) writeFileSync(join(dir,file),data);
    return dir;
  } catch (err) { rmSync(dir,{recursive:true,force:true}); throw err; }
}

export function schedule(tasks, subjects, repeat) {
  const trials = [];
  for (let r=0;r<repeat;r++) for (const [n,task] of tasks.entries()) {
    for (const i of subjects.keys()) {
      const subject = subjects[(i+n+r)%subjects.length];
      trials.push({task,subject,round:r+1});
    }
  }
  return trials;
}

async function trial({task,subject,round}, dir, options, signal) {
  const cwd = scratch(task);
  const record = {task:task.id,subject:subject.name,round};
  try {
    const prepared = prepare(subject,cwd);
    record.agent = prepared.info;
    const spec = await command(subject,prepared,task,cwd);
    const { answer, ...result } = await execute(spec,options.timeout ?? task.timeout,signal);
    Object.assign(record,result);
    if (record.status !== "completed") return record;
    const file = join(cwd,task.output);
    if (task.reply) {
      if (lstatSync(file,{throwIfNoEntry:false})) {
        return {...record,status:"fail",checks:[{label:"只读题以最终回复交付",pass:false}]};
      }
      writeFileSync(file,answer,{flag:"wx"});
    }
    const {pass,checks,review} = grade(task,cwd);
    if (review) record.review = review;
    record.status = pass ? "pass" : "fail";
    record.checks = checks;
    const stat = lstatSync(file,{throwIfNoEntry:false});
    if (stat?.isFile() && stat.nlink===1 && stat.size<=limit) {
      record.outputHash = digest(readFileSync(file));
      if (options.keep) {
        const output = join(dir,"outputs",task.id,String(round),subject.name);
        mkdirSync(output,{recursive:true,mode:0o700});
        cpSync(file,join(output,task.output));
      }
    }
    return record;
  } finally { rmSync(cwd,{recursive:true,force:true}); }
}

export async function run(tasks, subjects, options) {
  if (tasks.length * subjects.length * options.repeat > options.maxTrials) throw Error("Trial count exceeds --max-trials");
  const order = schedule(tasks,subjects,options.repeat);
  const cwd = scratch(tasks[0]);
  let agents;
  try { agents = subjects.map(subject=>prepare(subject,cwd).info); }
  finally { rmSync(cwd,{recursive:true,force:true}); }
  const manifest = {
    version:1, repeat:options.repeat, subjects:agents,
    grader:digest(readFileSync(join(root,"lib/grader.mjs"))),
    runner:digest(JSON.stringify(["agent","run","report"].map(name=>digest(readFileSync(join(root,"lib",name+".mjs")))))),
    tasks:tasks.map(t=>({id:t.id,domain:t.domain,hash:t.hash,timeout:options.timeout ?? t.timeout})),
    node:process.version, platform:process.platform, keep:!!options.keep,
  };
  if (!options.execute) {
    if (options.json) console.log(JSON.stringify({...manifest,execute:false,trials:order.length},null,2));
    else {
      console.log("Preview only. Add --execute to start agents.");
      console.log(tasks.map(t=>t.id).join(", "));
      for (const a of agents) console.log([a.name,a.bot,a.cli,a.model,a.thinking,a.skills && "skills="+a.skills,a.instructions && "instructions="+a.instructions].filter(Boolean).join(" · "));
      console.log(order.length + " trials, sequential · max " + order.reduce((n,x)=>n+(options.timeout ?? x.task.timeout),0) + " agent seconds");
    }
    return;
  }
  if (process.platform !== "linux" || !existsSync("/usr/bin/bwrap")) throw Error("Live runs require Linux bubblewrap");
  preflight(tasks);
  const id = new Date().toISOString().replace(/[:.]/g,"-")+"-"+randomUUID().slice(0,8);
  const dir = join(runs,id);
  mkdirSync(runs,{recursive:true,mode:0o700});
  mkdirSync(dir,{mode:0o700});
  writeFileSync(join(dir,"manifest.json"),JSON.stringify({...manifest,id},null,2)+"\n",{flag:"wx",mode:0o600});
  const log = join(dir,"trials.jsonl");
  writeFileSync(log,"",{flag:"wx",mode:0o600});
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  process.on("SIGINT",abort);
  process.on("SIGTERM",abort);
  console.error("Run "+id);
  try {
    for (const item of order) {
      if (ctrl.signal.aborted) break;
      let row;
      try { row = await trial(item,dir,options,ctrl.signal); }
      catch {
        row = {task:item.task.id,subject:item.subject.name,round:item.round,status:"error"};
        // 不记录异常中的参数、配置内容或环境变量。
        console.error("Trial setup or grading failed. Check command, mounts and Bot preview.");
      }
      appendFileSync(log,JSON.stringify(row)+"\n");
      console.error(row.task,row.subject,row.round,row.status);
      if (row.status === "error" || row.status === "output-limit") break;
    }
  } finally { process.off("SIGINT",abort); process.off("SIGTERM",abort); }
  const {groups,recorded,planned} = report(dir,options.json);
  if (ctrl.signal.aborted) return 130;
  if (recorded!==planned || groups.some(g=>g.errors || g.timeouts)) return 2;
  return groups.some(g=>g.failed) ? 1 : 0;
}
