import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { grade, load, read, root, suite } from "../lib/grader.mjs";
import { piOutput } from "../lib/agent.mjs";
import { summarize, trialSet } from "../lib/report.mjs";

const sandbox = {skip:!existsSync("/usr/bin/bwrap") && "needs Linux bubblewrap"};
function temp(t) {
  const path = mkdtempSync(join(tmpdir(),"hb-pipeline-"));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  return path;
}

function pipeline(t) {
  const dir = temp(t);
  for (const name of ["bench.mjs","lib","tasks","suites"])
    cpSync(join(root,name),join(dir,name),{recursive:true});
  const plan = join(dir,"plan.json");
  function cli(status,...args) {
    const result = spawnSync(process.execPath,[join(dir,"bench.mjs"),...args,"--json"],{
      encoding:"utf8",timeout:30000,maxBuffer:4*1024*1024,
    });
    assert.equal(result.status,status,result.stderr);
    return JSON.parse(result.stdout);
  }
  function experiment(subjects,status,...args) {
    writeFileSync(plan,JSON.stringify(subjects));
    return cli(status,subjects.length>1 ? "compare":"run","--plan",plan,"--execute",...args);
  }
  return {dir,cli,experiment};
}

test("invalid or duplicated rows never inflate completeness or pair counts",()=>{
  const meta = {tasks:[{id:"x",domain:"review"}],subjects:[{name:"a"}],repeat:2,runner:"version"};
  const row = {task:"x",subject:"a",round:1,status:"pass"};
  for (const patch of [{},{round:0},{round:3},{subject:"other"},{task:"other"},{round:2,status:"unknown"}])
    assert.throws(()=>summarize(meta,[row,{...row,...patch}]),/Invalid or duplicate/);
  assert.notEqual(trialSet(meta),trialSet({...meta,runner:"changed"}));
});

test("the last Pi turn must finish, even after a successful tool call",()=>{
  const turn = stopReason => JSON.stringify({type:"message_end",message:{
    role:"assistant",stopReason,content:[{type:"text",text:"{}"}],
  }});
  for (const reason of ["toolUse","length","aborted","error"])
    assert.equal(piOutput(turn(reason)).status,"error");
  assert.equal(piOutput(turn("toolUse")+"\n"+turn("stop")).status,"completed");
});

test("malformed submissions fail without terminating a run",async t=>{
  const good = JSON.parse(read(join(root,"tasks/review-gate/solution/answer.json")));
  for (const [id,answer] of [
    ["night-audit",{pairs:[[{},{}],[{toString:1},"x"]]}],
    ["review-gate",{...good,length:good.length}],
  ]) {
    const task = await load(id), cwd = temp(t);
    cpSync(task.workspace,cwd,{recursive:true});
    writeFileSync(join(cwd,"answer.json"),JSON.stringify(answer));
    assert.equal(grade(task,cwd).pass,false);
  }
});

// 将预设交付通过独立进程提交，走和实际实验相同的 CLI、隔离、判卷、存档与统计路径。
test("paired controls exercise every task via the CLI and replay every saved submission",sandbox,async t=>{
  const {dir,cli,experiment} = pipeline(t);
  const tasks = await suite("all");
  const subjects = ["solution","negative"].map(name=>{
    const responses = tasks.map(task=>[task.instruction,task.output,read(join(task.dir,name,task.output))]);
    const script = `
      const fs = require("node:fs");
      const prompt = fs.readFileSync(0,"utf8");
      const [,out,data] = JSON.parse(fs.readFileSync(process.argv[1],"utf8")).find(([s])=>prompt.includes(s));
      if (fs.existsSync(process.argv[2]) || fs.existsSync(process.argv[3])) process.exit(9);
      if (out==="answer.json" || out==="reply.txt") process.stdout.write(data);
      else fs.writeFileSync(out,data);
    `;
    const file = join(temp(t),name+".json");
    writeFileSync(file,JSON.stringify(responses));
    return {name,argv:[process.execPath,"-e",script,file,join(dir,"tasks"),root],readOnly:[file]};
  });
  const count = tasks.length;
  const result = experiment(subjects,1,"--suite","all","--max-trials",String(count*2),"--keep");
  assert.equal(result.summary.recorded,count*2);
  assert.equal(result.summary.pairs[0].baselineOnly,count);
  assert.equal(result.summary.groups[0].passed,count);
  assert.equal(result.summary.groups[1].failed,count);
  assert.deepEqual(cli(0,"report"),result);
  for (const task of tasks) for (const {name} of subjects) {
    const saved = join(dir,"runs",result.id,"outputs",task.id,"1",name,task.output);
    assert.deepEqual(readFileSync(saved),readFileSync(join(task.dir,name,task.output)));
    const submission = temp(t);
    cpSync(task.workspace,submission,{recursive:true});
    cpSync(saved,join(submission,task.output));
    const pass = name==="solution";
    assert.equal(cli(pass?0:1,"grade",task.id,submission).pass,pass);
  }
});

test("read-only edits, crashes, output overflow and deadlines produce distinct receipts",sandbox,t=>{
  const {dir,cli,experiment} = pipeline(t);
  const answer = read(join(root,"tasks/night-audit/solution/answer.json"));
  for (const [script,status,code,recorded] of [
    ["require('fs').writeFileSync('shifts.json','[]'); console.log(process.argv[1])","fail",1,2],
    ["require('fs').writeFileSync('answer.json',process.argv[1])","fail",1,2],
    ["process.exit(9)","error",2,1],
    ["process.stdout.write('x'.repeat(17*1024*1024))","output-limit",2,1],
    ["setInterval(()=>{},1000)","timeout",2,2],
  ]) {
    const result = experiment([{name:"probe",argv:[process.execPath,"-e",script,answer]}],code,
      "--task","night-audit","--repeat","2","--timeout","1");
    assert.deepEqual(result.trials.map(t=>t.status),Array(recorded).fill(status));
    assert.equal(result.summary.groups[0].completeTasks,code===1?1:0);
    assert.deepEqual(cli(0,"report",result.id),result);
    assert.deepEqual(readdirSync(join(dir,"runs",result.id)).sort(),["manifest.json","trials.jsonl"]);
  }
});
