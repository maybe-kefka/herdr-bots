#!/usr/bin/env node
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { load, grade, ids, read, suite, selfCheck } from "./lib/grader.mjs";
import { history, report } from "./lib/report.mjs";
import { run, runs } from "./lib/run.mjs";

const help = `herdr-bots benchmark · node .benchmark/bench.mjs <command>
  list [--suite all|standard|smoke|public|exercism|bbh|ifeval|terminal-bench|<domain>]
  check [--suite <suite> | --task <id>]
  grade <task> <submission-directory>
  run <bot> [--home <dir>] [--cli <pi|agy>] [--model <id>] [--thinking <level>]
  compare <bot> <bot> ... | compare <bot> --ablate-skills|--ablate-instructions
  run --plan <subjects.json> | compare --plan <subjects.json>
  method list | method run <scenario> | method report <run-id>
  history | report [<run-id>]

Run and compare preview by default. Add --execute to call real agents.
  --suite <name> | --task <id>    Default smoke
  --repeat <n>                     Trials per task and subject (default 1)
  --timeout <seconds>              Override the task deadline per agent
  --max-trials <n>                 Refuse larger runs (default 24)
  --keep                           Save submitted files in the private run directory
  --json                           Machine-readable stdout`;

function number(value, max) {
  if (!/^[1-9]\d*$/.test(value) || Number(value)>max) throw Error("Expected integer from 1 to "+max);
  return Number(value);
}

async function main() {
  if (process.argv[2]==="method") {
    const {method}=await import("./methodology/cli.mjs");
    return method(process.argv.slice(3));
  }
  const flags = ["help","execute","keep","json","ablate-skills","ablate-instructions"];
  const strings = ["suite","task","repeat","timeout","max-trials","plan","home","cli","model","provider","thinking"];
  const {positionals:[cmd,...args],values:v} = parseArgs({
    allowPositionals:true,options:Object.fromEntries([...flags,...strings].map(k=>[k,{type:flags.includes(k)?"boolean":"string"}])),
  });
  if (!cmd || v.help) return console.log(help);
  if (v.suite && v.task) throw Error("Choose --suite or --task");
  const experiment = ["run","compare"].includes(cmd);
  if (!experiment) for (const key of Object.keys(v)) {
    if (key !== "json" && !(["list","check"].includes(cmd) && ["suite","task"].includes(key)))
      throw Error("Unsupported option: --"+key);
  }
  if (cmd === "history") {
    if (args.length) throw Error("history takes no arguments");
    const rows = history(runs);
    return v.json ? console.log(JSON.stringify(rows,null,2)) : console.table(rows);
  }
  if (cmd === "report") {
    const id = args[0] ?? history(runs).at(-1)?.id;
    if (args.length>1 || !/^\d[\dTZa-f-]+$/.test(id ?? "")) throw Error("Expected a run ID");
    report(join(runs,id),v.json);
    return;
  }
  if (cmd === "grade") {
    if (args.length !== 2) throw Error("Expected a task and submission directory");
    const result = grade(await load(args[0]),resolve(args[1]));
    console.log(JSON.stringify(result,null,v.json?0:2));
    return result.pass ? 0 : 1;
  }
  if (!experiment && (!["list","check"].includes(cmd) || args.length)) throw Error("See --help for commands");
  const tasks = v.task ? [await load(v.task)] : await suite(v.suite ?? (experiment?"smoke":"all"));
  if (!experiment) {
    if (cmd === "check") {
      if (!v.task && (!v.suite || v.suite==="all")) {
        const registered = [...await suite("standard"),...await suite("public")].map(t=>t.id);
        if (registered.length!==ids().length || new Set(registered).size!==ids().length)
          throw Error("Register each task once in standard or a public suite");
      }
      for (const t of tasks) selfCheck(t);
    }
    const rows = tasks.map(({id,title,domain,timeout,output})=>({id,title,domain,timeout,output}));
    if (v.json) console.log(JSON.stringify(rows,null,2));
    else if (cmd === "list") console.table(rows);
    else console.log(tasks.length+" tasks passed: initial rejected, solution accepted, negative rejected");
    return;
  }
  const options = {repeat:number(v.repeat ?? "1",100),maxTrials:number(v["max-trials"] ?? "24",1000),
    timeout:v.timeout===undefined?undefined:number(v.timeout,3600),execute:v.execute,json:v.json,keep:v.keep};
  const overrides = Object.fromEntries(["home","cli","provider","model","thinking"].filter(k=>v[k]!==undefined).map(k=>[k,v[k]]));
  if (v["ablate-skills"] && v["ablate-instructions"]) throw Error("Change one variable per comparison");
  const ablation = v["ablate-skills"] ? "skills" : v["ablate-instructions"] ? "instructions" : null;
  let subjects;
  if (v.plan) {
    if (args.length || ablation || Object.keys(overrides).length) throw Error("Use --plan without bot overrides");
    subjects = JSON.parse(read(v.plan));
  } else {
    subjects = args.map(bot=>({name:bot,bot,...overrides}));
    if (ablation) {
      if (cmd!=="compare" || subjects.length!==1) throw Error("Use compare <bot> --ablate-"+ablation);
      subjects.push({...subjects[0],name:args[0]+"-no-"+ablation,[ablation]:false});
    }
  }
  if (!Array.isArray(subjects) || (cmd==="run" ? subjects.length!==1 : subjects.length<2) ||
      new Set(subjects.map(s=>s.name)).size!==subjects.length)
    throw Error("run needs one subject; compare needs at least two distinct subject names");
  return run(tasks,subjects,options);
}

try { process.exitCode = (await main()) ?? 0; }
catch (error) { console.error("bench:",error.message); process.exitCode = 2; }
