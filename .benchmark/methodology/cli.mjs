import { parseArgs } from "node:util";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { base, scenario, variants } from "./workspace.mjs";
import { experiment, report } from "./experiment.mjs";

const help=`node .benchmark/bench.mjs method list
node .benchmark/bench.mjs method run <scenario> [--arms cli,skill] [--parallel-arms] [--execute]
  --model <provider/model#variant>  Zero-cost OpenCode model (default opencode/deepseek-v4.1-flash-free#high)
  --repeat <n> --rounds <n> --max-calls <n> --design-seconds <n> --work-seconds <n>
  --candidate <directory>         candidate Skill docs for revised
node .benchmark/bench.mjs method report <run-id> [--json]
node .benchmark/bench.mjs method recheck <run-id>`;

function number(s,max) {
  if(!/^[1-9]\d*$/.test(s)||Number(s)>max)throw Error("expected integer from 1 to "+max);
  return Number(s);
}

export async function method(args) {
  const strings=["arms","model","repeat","rounds","candidate","max-calls","design-seconds","work-seconds"];
  const {values:v,positionals:[cmd,id,...rest]}=parseArgs({args,allowPositionals:true,options:{
    ...Object.fromEntries(strings.map(k=>[k,{type:"string"}])),help:{type:"boolean"},"parallel-arms":{type:"boolean"},execute:{type:"boolean"},json:{type:"boolean"}
  }});
  if(!cmd||v.help)return console.log(help);
  if(rest.length || cmd!=="run"&&Object.keys(v).some(k=>k!=="json")) throw Error(help);
  if(cmd==="list"&&!id) {
    const scenarios=["scenarios","evolution"].flatMap(dir=>readdirSync(join(base,dir)).filter(f=>f.endsWith(".json"))
      .map(f=>scenario(f.slice(0,-5))).map(s=>({name:s.id,title:s.title,rounds:s.rounds.length})));
    if(v.json)console.log(JSON.stringify({scenarios,variants},null,2));
    else {console.table(scenarios);console.table(Object.entries(variants).map(([name,s])=>({name,description:s.description})));}
    return;
  }
  if(cmd==="recheck") {
    const {recheck}=await import("./recheck.mjs");
    const result=await recheck(id);
    console.log(JSON.stringify(result,null,2));
    return result.changes.length||result.unavailable?1:0;
  }
  const controller=new AbortController();
  const abort=()=>controller.abort();
  let result;
  if(cmd==="report") result=report(id);
  else if(cmd==="run") {
    const options={scenario:id,arms:(v.arms??"cli,skill").split(","),repeat:number(v.repeat??"1",20),
      rounds:v.rounds?number(v.rounds,scenario(id).rounds.length):undefined,
      candidate:v.candidate,execute:v.execute,parallelArms:v["parallel-arms"],model:v.model??"opencode/deepseek-v4.1-flash-free#high",
      maxCalls:number(v["max-calls"]??"64",1000),designSeconds:number(v["design-seconds"]??"300",1800),
      workSeconds:number(v["work-seconds"]??"120",1800)};
    if(!/^opencode\/[\w.-]+-free(?:#[\w-]+)?$/.test(options.model))throw Error("expected opencode/<model>-free[#variant]");
    process.on("SIGINT",abort);process.on("SIGTERM",abort);
    try {result=await experiment(options,undefined,controller.signal);}
    finally {process.off("SIGINT",abort);process.off("SIGTERM",abort);}
    if(!v.execute){
      if(!v.json)console.log("Preview only. Add --execute to start designers and downstream agents.");
      console.log(JSON.stringify({...result,execute:false},null,2));return;
    }
  } else throw Error(help);
  const {meta,groups,pairs,rows}=result;
  if(v.json)console.log(JSON.stringify(result,null,2));
  else {
    console.log(meta.id,meta.scenario,meta.model);
    console.table(groups.map(({design,downstream,...g})=>({...g,designSeconds:design.seconds,workSeconds:downstream.seconds})));
    if(pairs.length)console.table(pairs);
    for(const r of rows)console.log(r.repeat,r.arm,r.round,r.invalid??r.design.status,
      r.review?.checks.filter(c=>c.pass===false).map(c=>c.label).join(", ")??"",r.work.map(w=>w.id+"="+w.status).join(" "));
  }
  if(cmd==="report")return;
  if(controller.signal.aborted)return 130;
  if(rows.length!==meta.rounds*meta.repeat*meta.arms.length||groups.some(g=>g.errors)||rows.some(r=>r.design.status!=="completed"))return 2;
  return groups.some(g=>g.invalid||g.blocked||g.failed||g.designPassed<g.designChecks)?1:0;
}
