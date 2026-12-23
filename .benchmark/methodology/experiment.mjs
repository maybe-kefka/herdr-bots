import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { digest, read } from "../lib/grader.mjs";
import { base, clean, designPrompt, hashTree, isRuntime, json, material, restore, runs, save, scenario, snapshot, temporary, validName } from "./workspace.mjs";
import { invoke } from "./sandbox.mjs";
import { evaluate } from "./evaluate.mjs";
import { job } from "./jobs.mjs";

export function plan(options) {
  const study=scenario(options.scenario);
  const arms=options.arms.map(name=>material(name,options.candidate));
  if(!arms.length || new Set(arms.map(a=>a.name)).size!==arms.length) throw Error("choose distinct variants");
  const selected=study.rounds.slice(0,options.rounds);
  const calls=selected.reduce((n,r)=>n+r.jobs.length+1,0)*arms.length*options.repeat;
  if(calls>options.maxCalls) throw Error("exceeds --max-calls");
  const fingerprints=Object.fromEntries(["workspace","sandbox","jobs","evaluate","experiment","../lib/agent","../lib/grader"].map(k=>[k,digest(read(join(base,k+".mjs")))]));
  for(const task of ["preserve-draft","readme-safety"]) {
    fingerprints[task]=hashTree(snapshot(join(base,"../tasks",task)));
  }
  const manifest={scenario:study.id,model:options.model,rounds:selected.length,repeat:options.repeat,
    arms:arms.map(({name,hash,files})=>({name,hash,files:files.size})),maxSessions:calls,
    designSeconds:options.designSeconds,workSeconds:options.workSeconds,
    parallelArms:!!options.parallelArms,
    version:digest(JSON.stringify({study,fingerprints})),node:process.version};
  return {manifest,arms,selected};
}

export function seeds(round) {
  const files=new Map();
  for(const name of round.repos??[]) {
    // 独立空仓，无宿主 Git 配置。
    files.set(name+"/.git/HEAD",Buffer.from("ref: refs/heads/main\n"));
    files.set(name+"/.git/refs/heads/.keep",Buffer.alloc(0));
    files.set(name+"/.git/objects/info/.keep",Buffer.alloc(0));
  }
  return files;
}

function traceOf(actor,selected) {
  return {
    entry:actor.spec,
    actor:{...["mode","bot","cli","team","role","spawn"].reduce((fields,key)=>{
      if(selected?.[key]!==undefined) fields[key]=selected[key];
      return fields;
    },{})},
    delegation:actor.delegation??null,
    dispatchEvidence:actor.dispatchEvidence??null,
    dependencies:selected?.dependencies??[],
    rules:selected?.ruleSources??[],
  };
}

async function downstream(id,env,submissions,context) {
  const {call,options,out,signal}=env;
  let work;
  try {work=await job(id,submissions);}
  catch(e) {
    if(e.message==="no-writer-output")return {id,status:"blocked",reason:e.message};
    throw e;
  }
  const actor=context[work.slot];
  if(!actor)return {id,status:"blocked",reason:"unresolved-entry"};
  // 委派入口保留原只读上下文与有效写者上下文：只读工单用原上下文，写工单用写者上下文。
  const selected=actor.delegation && !work.output ? actor : (actor.effective??actor);
  const trace=traceOf(actor,selected);
  if(work.output && selected.mode==="ro")return {id,status:"blocked",reason:"read-only-writer",...trace};
  const dir=temporary();
  try {
    restore(dir,work.files);
    const agentsPath=join(dir,".agents");
    const hadAgents=existsSync(agentsPath);
    const assets=selected.assets??new Map();
    if(assets.size)mkdirSync(agentsPath,{recursive:true});
    const hasSkills=[...assets.keys()].some(key=>key.startsWith("skills/"));
    const hasRules=[...assets.keys()].some(key=>key.startsWith("rules/"));
    const rulesNotice=hasRules ? (selected.ruleEntry
      ? `入口文档位于 .agents/rules/${selected.ruleEntry}，其中声明的相对引用以该文件所在目录为基准；已解析的依赖按原相对层级只读放在 .agents/rules/。`
      : ".agents/rules/ 下只读提供入口文档声明的相对依赖。") : "";
    const prompt=[
      ...selected.docs.map(d=>d.text),
      hasSkills?"可在 .agents/skills 下查阅已选技能。":"",
      rulesNotice,
      "只处理当前工单，独立完成，不联网查资料，不启动其他模型或派发。只使用当前工作目录中的材料。",
      work.prompt,
    ].filter(Boolean).join("\n\n");
    const {answer,...result}=await call({dir,prompt,model:options.model,timeout:options.workSeconds,
      readonly:!work.output,assets,signal});
    const row={id,slot:work.slot,...trace,probe:work.hash??hashTree(work.files),promptHash:digest(prompt),...result};
    if(result.status!=="completed")return row;
    if(assets.size && !hadAgents)rmSync(agentsPath,{recursive:true,force:true});
    let entries;
    try {entries=snapshot(dir);}
    catch {return {...row,status:"fail",reason:"unsafe-output"};}
    if(work.output)restore(join(out,id+".submission"),entries);
    const output=work.output?entries.get(work.output):Buffer.from(answer);
    if(output) {
      submissions[id]=output.toString();
      writeFileSync(join(out,id+".txt"),output,{mode:0o600});
      row.outputHash=digest(output);
    }
    if(work.output)row.submissionHash=hashTree(entries);
    const scored=work.judge(dir,answer);
    const intact=!!work.output || hashTree(entries)===hashTree(work.files);
    return {...row,status:scored.pass&&intact?"pass":"fail",checks:scored.checks};
  } finally {clean(dir);}
}

async function roundTrial(round,index,arm,state,env) {
  const {out,call,options,signal}=env;
  mkdirSync(out,{recursive:true,mode:0o700});
  const dir=temporary(),record={arm:arm.name,round:index+1,work:[]};
  try {
    const before=state.files??new Map();
    restore(dir,new Map([...before,...seeds(round)]));
    const prompt=designPrompt(round,arm.name,index);
    const assets=new Map([...arm.files].map(([k,v])=>["skills/herdr-bots/"+k,v]));
    const {answer,...result}=await call({dir,prompt,model:options.model,assets,
      timeout:options.designSeconds,signal});
    record.design={...result,promptHash:digest(prompt)};
    if(result.status!=="completed")return record;
    const reject=reason=>{
      record.invalid=reason;
      record.work=round.jobs.map(id=>({id,status:"blocked",reason:"invalid-design"}));
      return record;
    };
    let files;
    try {files=snapshot(dir);}
    catch(e){return reject(e.message);}
    const saved=new Map([...files].filter(([k])=>!isRuntime(k)));
    restore(join(out,"workspace"),saved);
    record.workspaceHash=hashTree(saved);
    let audit;
    try { audit=evaluate({round,dir,files,before,arm:arm.name,previous:state.previous}); }
    catch(e){return reject(e.message);}
    record.review=audit.summary;
    state.files=saved;
    state.previous=record.review;
    const submissions={};
    for(const id of round.jobs){
      if(signal?.aborted)break;
      const row=await downstream(id,env,submissions,audit.resolved);
      record.work.push(row);
      if(!["pass","fail","blocked"].includes(row.status))break;
    }
    return record;
  } finally {clean(dir);}
}

export async function experiment(options,call=invoke,signal) {
  const {manifest,selected,arms}=plan(options);
  if(!options.execute)return manifest;
  const id=new Date().toISOString().replace(/[:.]/g,"-")+"-"+randomUUID().slice(0,8);
  const dir=join(options.output??runs,id);
  const meta={...manifest,id};
  save(join(dir,"manifest.json"),meta);
  console.error("Method run "+id);
  const rows=[];
  for(let rep=0;rep<options.repeat;rep++) {
    const states=arms.map(()=>({}));
    async function trial(n,i) {
      if(signal?.aborted) return false;
      const arm=arms[n],round=selected[i];
      const out=join(dir,String(rep+1),arm.name,String(i+1));
      console.error("Design",rep+1,arm.name,i+1);
      const runSession=request=>call({...request,arm:arm.name,round:i+1,repeat:rep+1});
      const row=await roundTrial(round,i,arm,states[n],{out,options,call:runSession,signal});
      row.repeat=rep+1;
      rows.push(row);
      save(join(out,"result.json"),row);
      save(join(dir,"results.json"),rows);
      console.error("Result",arm.name,row.design.status,row.invalid??"",row.work.map(x=>x.id+"="+x.status).join(" "));
      return row.design.status==="completed" && row.work.every(w=>["pass","fail","blocked"].includes(w.status));
    }
    if(options.parallelArms) {
      // 各组独立推进。组内必须等上一轮归档，才能用它的工作区启动下一轮。
      const results=await Promise.allSettled(arms.map(async (_,n)=>{
        for(const i of selected.keys()) if(!await trial(n,i))return false;
        return true;
      }));
      const error=results.find(r=>r.status==="rejected");
      if(error)throw error.reason;
      if(results.some(r=>!r.value))break;
    } else {
      for(const i of selected.keys())for(const j of arms.keys())
        if(!await trial((rep+i+j)%arms.length,i))return summarize(meta,rows);
    }
  }
  return summarize(meta,rows);
}

export function summarize(meta,rows) {
  const keys=new Set();
  for(const r of rows) {
    const key=JSON.stringify([r.arm,r.repeat,r.round]);
    if(!meta.arms.some(a=>a.name===r.arm)||!Number.isInteger(r.repeat)||!Number.isInteger(r.round)||
        r.repeat<1||r.repeat>meta.repeat||r.round<1||r.round>meta.rounds||keys.has(key)||
        !Array.isArray(r.work)||new Set(r.work.map(w=>w.id)).size!==r.work.length)
      throw Error("Invalid or duplicate record");
    keys.add(key);
  }
  const groups=meta.arms.map(({name})=>{
    const samples=rows.filter(r=>r.arm===name);
    const design=samples.map(r=>r.design);
    const checks=samples.flatMap(r=>r.review?.checks??[]).filter(c=>c.pass!==null);
    const work=samples.flatMap(r=>r.work);
    const totals=items=>({
      seconds:items.reduce((n,r)=>n+(r.elapsedMs??0),0)/1000,
      tools:items.reduce((n,r)=>n+(r.tools??0),0),
      ...Object.fromEntries(["input","output","reasoning","cacheRead","cacheWrite","reportedCost"]
        .map(k=>[k,items.some(r=>r.status!=="blocked" && !Number.isFinite(r.usage?.[k]))?null:
          items.reduce((n,r)=>n+(r.usage?.[k]??0),0)])),
    });
    const count=status=>work.filter(w=>w.status===status).length;
    return {name,rounds:samples.length,designPassed:checks.filter(c=>c.pass).length,designChecks:checks.length,
      invalid:samples.filter(r=>!r.review).length,passed:count("pass"),failed:count("fail"),blocked:count("blocked"),
      errors:work.filter(w=>!["pass","fail","blocked"].includes(w.status)).length,
      design:totals(design),downstream:totals(work)};
  });
  const pairs=[];
  for(const group of groups.slice(1)) {
    const tally={first:groups[0].name,other:group.name,both:0,firstOnly:0,otherOnly:0,neither:0,missing:0};
    const a=rows.filter(r=>r.arm===tally.first);
    const b=rows.filter(r=>r.arm===tally.other);
    for(const row of a) {
      const match=b.find(x=>x.round===row.round&&x.repeat===row.repeat);
      for(const x of row.work) {
        const y=match?.work.find(w=>w.id===x.id);
        if(!y || ![x,y].every(w=>["pass","fail"].includes(w.status))) continue;
        tally[x.status==="pass"?(y.status==="pass"?"both":"firstOnly"):(y.status==="pass"?"otherOnly":"neither")]++;
      }
    }
    tally.missing=meta.maxSessions/meta.arms.length-meta.repeat*meta.rounds-tally.both-tally.firstOnly-tally.otherOnly-tally.neither;
    pairs.push(tally);
  }
  return {meta,groups,pairs,rows};
}

export function report(id,output=runs) {
  if(!validName(id) || !/^\d[\dTZa-f-]+$/.test(id))throw Error("expected a run id");
  const dir=join(output,id);
  return summarize(json(join(dir,"manifest.json")),json(join(dir,"results.json")));
}
