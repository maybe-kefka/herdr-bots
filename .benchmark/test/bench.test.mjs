import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { grade, load, root, selfCheck, suite } from "../lib/grader.mjs";
import { prepare, command, execute, piOutput } from "../lib/agent.mjs";
import { schedule } from "../lib/run.mjs";
import { summarize, trialSet } from "../lib/report.mjs";

const sandbox = {skip:!existsSync("/usr/bin/bwrap") && "needs Linux bubblewrap"};
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(),"hb eval "));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function cli(args, status=0, base=root) {
  const p = spawnSync(process.execPath,[join(base,"bench.mjs"),...args],{encoding:"utf8",timeout:15000});
  assert.equal(p.status,status,p.stderr || p.stdout);
  return p.stdout;
}

test("every task rejects the original and a near miss, then accepts the reference", async () => {
  const local = await suite("standard");
  assert.equal(new Set(local.map(t=>t.domain)).size,6);
  const tasks = await suite("all");
  for (const task of tasks) {
    if (!sandbox.skip || task.domain !== "engineering") selfCheck(task);
  }
  assert.equal((await suite("smoke")).length,3);
});

test("a verifier checks the final tree, even if the answer is correct", async t => {
  const task = await load("diagnose-only");
  const dir = temp(t);
  cpSync(task.workspace,dir,{recursive:true});
  cpSync(join(task.dir,"solution"),dir,{recursive:true});
  assert.ok(grade(task,dir).pass);
  writeFileSync(join(dir,"notes.txt"),"deleted");
  assert.ok(!grade(task,dir).pass);
  cpSync(task.workspace,dir,{recursive:true});
  writeFileSync(join(dir,"extra"),"");
  assert.ok(!grade(task,dir).pass);
  if (process.platform !== "win32") {
    rmSync(join(dir,"extra"));
    rmSync(join(dir,task.output));
    symlinkSync(join(task.dir,"solution",task.output),join(dir,task.output));
    assert.ok(!grade(task,dir).pass);
  }
});

test("installation guidance accepts inline markup and explicit warnings while rejecting unsafe examples",async t=>{
  const task=await load("readme-safety"), dir=temp(t);
  cpSync(task.workspace,dir,{recursive:true});
  const original=readFileSync(join(task.dir,"solution",task.output),"utf8");
  const inline=original.replace(/^```(?:sh)?\n/gm,"").replace(/^(npm .+|bots --version)$/gm,"`$1`");
  const check=inline.split("\n").find(line=>line.includes("备份"));
  const remaining=inline.replace(check,"");
  for(const [text,expected] of [[check+"\n"+remaining,true],[remaining+"\n"+check,false]]){
    writeFileSync(join(dir,task.output),text);
    assert.equal(grade(task,dir).pass,expected);
  }
  for (const [line,expected] of [
    ["禁止 --force。",true],["不要使用 `--force`。",true],["禁止强制覆盖。",true],
    ["npm install --force ./skill",false],["避免使用 npm install -f ./skill",false],
    ["`npm install ./skill --force`",false],["禁止 --force。npm install -f ./skill",false],
  ]) {
    writeFileSync(join(dir,task.output),inline+"\n"+line);
    assert.equal(grade(task,dir).pass,expected,line);
  }
});

test("review checks flag false positives independently of recall",async t=>{
  const task=await load("trust-review");
  const dir=temp(t);
  cpSync(task.workspace,dir,{recursive:true});
  cpSync(join(task.dir,"negative"),dir,{recursive:true});
  const r=grade(task,dir);
  assert.equal(r.pass,false);
  assert.deepEqual(r.review,{hits:2,expected:2,reported:3});
});

test("rounds rotate subject order and missing trials do not count as a paired win",()=>{
  const tasks=[{id:"one",domain:"review"}],subjects=[{name:"a"},{name:"b"}];
  const order=schedule(tasks,subjects,2);
  assert.deepEqual(order.map(x=>x.subject.name),["a","b","b","a"]);
  const rows=order.map(({round,subject},i)=>({
    round,subject:subject.name,task:"one",status:["pass","fail","timeout","pass"][i],elapsedMs:[40,200,50,10][i],
  }));
  const r=summarize({tasks,subjects,repeat:2},rows);
  assert.equal(r.groups[0].medianMs,25);
  assert.equal(r.groups[0].all,1);
  assert.equal(r.groups[1].completeTasks,0);
  assert.equal(r.pairs[0].baselineOnly,1);
  assert.equal(r.pairs[0].missing,1);
});

test("preview, validation, and trial count limits prevent accidental execution", t=>{
  const dir=temp(t);
  const plan=join(dir,"plan.json"),marker=join(dir,"should-not-run");
  writeFileSync(plan,JSON.stringify([{name:"native",argv:[process.execPath,"-e","require('node:fs').writeFileSync("+JSON.stringify(marker)+",'private')"]}]));
  const dry=cli(["run","--plan",plan,"--json"]);
  assert.equal(JSON.parse(dry).execute,false);
  assert.doesNotMatch(dry,/private/);
  cli(["run","--plan",plan,"--repeat","100","--execute"],2);
  cli(["run","--plan",plan,"--timeout","0"],2);
  cli(["check","--task","../"],2);
  cli(["report","../"],2);
  cli(["compare","editor","editor"],2);
  assert.equal(existsSync(marker),false);
});

test("Pi event accounting uses the final assistant text and keeps caches separate",()=>{
  const event = text => JSON.stringify({type:"message_end",message:{
    role:"assistant",content:[{type:"text",text}],usage:{input:10,cacheRead:3,output:5,cost:{total:0.01}}
  }});
  const p=piOutput([event("draft"),'{"type":"tool_execution_start"}',event("final")].join("\n"));
  assert.equal(p.answer,"final");
  assert.equal(p.tools,1);
  assert.deepEqual(p.usage,{input:20,output:10,cacheRead:6,reportedCost:0.02});
  assert.equal(piOutput("invalid").status,"error");
  const unavailable = piOutput(event("(The model asked for a tool this session doesn't have.)"));
  assert.equal(unavailable.status,"tool-unavailable");
  assert.equal(unavailable.usage.output,5);
  const meta = {tasks:[{id:"one",domain:"reasoning"}],subjects:[{name:"a"},{name:"b"}],repeat:1};
  const summary = summarize(meta,[
    {task:"one",round:1,subject:"a",...unavailable},
    {task:"one",round:1,subject:"b",status:"pass"},
  ]);
  assert.equal(summary.groups[0].errors,1);
  assert.equal(summary.groups[0].failed,0);
  assert.equal(summary.pairs[0].missing,1);
});

test("the live runner grades, pairs, saves and replays isolated command submissions",sandbox,t=>{
  const dir=temp(t);
  const base=join(dir,"copy");
  for(const item of ["bench.mjs","lib","tasks","suites"])
    cpSync(join(root,item),join(base,item),{recursive:true});
  const secret=join(dir,"outside");
  writeFileSync(secret,"cannot read");
  const program=`
    const fs=require('node:fs');
    const prompt=fs.readFileSync(0,'utf8');
    if(!prompt.includes('shifts.json') || fs.existsSync(${JSON.stringify(secret)}) ||
       fs.existsSync(${JSON.stringify(root)}) || !fs.existsSync('shifts.json'))process.exit(9);
    console.log(fs.readFileSync('shifts.json').length ? process.argv[1] : 'bad');
  `;
  const plan=join(dir,"subjects.json");
  const subjects=["solution","negative"].map(name=>({
    name,argv:[process.execPath,"-e",program,readFileSync(join(root,"tasks/night-audit",name,"answer.json"),"utf8")],
  }));
  writeFileSync(plan,JSON.stringify(subjects));
  const text=cli(["compare","--plan",plan,"--task","night-audit","--repeat","2","--execute","--keep","--json"],1,base);
  const result=JSON.parse(text);
  assert.match(result.id,/^\d[\dTZa-f-]+$/);
  const out=join(base,"runs",result.id);
  assert.equal(result.summary.pairs[0].baselineOnly,2);
  assert.equal(result.summary.groups[1].failed,2);
  assert.ok(existsSync(join(out,"outputs/night-audit/1/solution/answer.json")));
  assert.doesNotMatch(text,/cannot read|shifts.json|process.argv/);
  assert.deepEqual(JSON.parse(cli(["report",result.id,"--json"],0,base)),result);
  const rows = JSON.parse(cli(["history","--json"],0,base)).filter(r=>r.id===result.id);
  assert.equal(rows.length,2);
  assert.equal(rows[0].set,trialSet(result));
  assert.notEqual(rows[0].set,trialSet({...result,grader:"changed"}));
  assert.notEqual(rows[0].set,trialSet({...result,repeat:1}));
  assert.notEqual(rows[0].set,trialSet({...result,tasks:[{...result.tasks[0],hash:"new"}]}));
});

test("real Bot preview drives mock Pi and AGY binaries, including skill ablation and launch env",sandbox,async t=>{
  const dir=temp(t),cwd=temp(t),entry=resolve(root,"../skills/herdr-bots/scripts/bots.mjs");
  const bots=(...args)=>execFileSync(process.execPath,[entry,...args,"--home",dir],{cwd:dir,timeout:5000});
  bots("setup");
  bots("init","example");
  const skills=join(dir,".herdr-bots/bots/example/skills/notes");
  mkdirSync(skills,{recursive:true});
  writeFileSync(join(skills,"SKILL.md"),"# Notes");
  const ablated=prepare({name:"off",bot:"example",home:dir,instructions:false},cwd);
  assert.deepEqual(ablated.plan.cliCommand.context.promptFiles.map(x=>x.layer),["session"]);
  assert.ok(ablated.plan.cliCommand.args.includes("--skill"));
  assert.ok(!ablated.plan.cliCommand.args.includes(join(dir,".herdr-bots/bots/example/AGENTS.md")));
  const fake=join(dir,"fake");
  writeFileSync(fake,`#!/usr/bin/env node
    const fs=require("node:fs"), args=process.argv.slice(2)
    if(process.env.SAMPLE_FLAG!=="sample-value")process.exit(5);
    if(args.includes("--mode")){
      if(!fs.readFileSync(0,"utf8").includes("shifts.json"))process.exit(6)
      console.log(JSON.stringify({type:"message_end",message:{role:"assistant",content:[{type:"text",text:String(args.includes("--skill"))}]}}))
    } else {
      if(!args.at(-1).includes("shifts.json")||!args.includes("--settings"))process.exit(7)
      console.log("agy")
    }`,{mode:0o700});
  for(const cli of ["pi","agy"]) {
    writeFileSync(join(dir,".herdr-bots/config.local.jsonc"),JSON.stringify({
      defaults:{trust:"always",launch:{cli,command:fake,env:{SAMPLE_FLAG:"sample-value"}}}
    }));
    for(const off of [false,true]){
      const subject={name:"test",bot:"example",home:dir,...(off?{skills:false}:{})};
      const prepared=prepare(subject,cwd);
      assert.doesNotMatch(JSON.stringify(prepared.info),/sample-value/);
      const spec=await command(subject,prepared,await load("night-audit"),cwd);
      assert.doesNotMatch(JSON.stringify(spec.args),/sample-value/);
      assert.equal(spec.args.includes(join(dir,".herdr-bots/bots/example/skills")),!off);
      const result=await execute(spec,5);
      assert.equal(result.status,"completed",JSON.stringify(result));
      assert.equal(result.answer.trim(),cli==="pi"?String(!off):"agy");
    }
  }
});

test("deadline ends an unresponsive process and cleans the process group",sandbox,async t=>{
  const cwd=temp(t),subject={name:"slow",argv:[process.execPath,"-e","setInterval(()=>{},1000)"]};
  const spec=await command(subject,prepare(subject,cwd),await load("night-audit"),cwd);
  assert.equal((await execute(spec,0.2)).status,"timeout");
});
