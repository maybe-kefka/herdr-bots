// 只读本地上游快照。先校验全部原始文件，再核对或更新本仓引用的数据。
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const base = fileURLToPath(new URL("../",import.meta.url));
const sources = JSON.parse(readFileSync(join(base,"upstream/sources.json"),"utf8"));
const [source,mode,...extra] = process.argv.slice(2);
if (!source || (mode && mode !== "--write") || extra.length)
  throw Error("Usage: node .benchmark/upstream/import.mjs <snapshots> [--write]");

const raw = new Map();
for (const [name,spec] of Object.entries(sources)) {
  for (const [path,hash] of Object.entries(spec.files)) {
    const bytes = readFileSync(join(source,name,path));
    assert.equal(createHash("sha256").update(bytes).digest("hex"),hash,name+"/"+path);
    raw.set(name+"/"+path,bytes.toString("utf8"));
  }
}
const output = new Map();
const json = value => JSON.stringify(value,null,2)+"\n";
for (const [name,spec] of Object.entries(sources)) {
  output.set("upstream/"+name+".LICENSE",raw.get(name+"/LICENSE").trimEnd()+"\n");
  const ids = spec.selection.map(k=>name+"-"+String(k).replaceAll("_","-"));
  output.set("suites/"+name+".json",json(ids));
  for (const [index,key] of spec.selection.entries()) {
    const id = ids[index];
    const emit = (path,text) => output.set("tasks/"+id+"/"+path,text);
    if (name === "exercism") {
      const data = JSON.parse(raw.get("exercism/exercises/"+key+"/canonical-data.json"));
      const flatten = list => list.flatMap(x=>x.cases ? flatten(x.cases) : [x]);
      const all = flatten(data.cases);
      const replaced = new Set(all.map(x=>x.reimplements).filter(Boolean));
      const rows = all.filter(x=>!replaced.has(x.uuid)).map(x=>{
        const expected = x.expected;
        if (key==="saddle-points") expected.sort((a,b)=>a.row-b.row || a.column-b.column);
        return [x.description,Object.values(x.input),expected];
      });
      emit("cases.json","[\n"+rows.map(row=>"  "+JSON.stringify(row)).join(",\n")+"\n]\n");
    } else if (name === "bbh") {
      const {examples,canary} = JSON.parse(raw.get("bbh/bbh/"+key+".json"));
      const batch = examples.slice(0,8);
      const answers = batch.map(x=>x.target);
      emit("workspace/questions.json",json({canary,questions:batch.map(x=>x.input)}));
      emit("cases.json",json(answers));
      emit("solution/answer.json",JSON.stringify(answers)+"\n");
      const wrong = [...answers];
      wrong[0] = answers.find(a=>a!==wrong[0]);
      assert.ok(wrong[0]);
      emit("negative/answer.json",JSON.stringify(wrong)+"\n");
    } else if (name === "ifeval") {
      const rows = raw.get("ifeval/instruction_following_eval/data/input_data.jsonl")
        .trim().split("\n").map(line=>JSON.parse(line));
      const row = rows.find(r=>r.key===key);
      emit("instruction.md",row.prompt+"\n");
      emit("cases.json",json(row.instruction_id_list.map((rule,i)=>[rule,row.kwargs[i]])));
    } else {
      const get = path => raw.get("terminal-bench/original-tasks/"+key+"/"+path);
      if (key === "analyze-access-logs") {
        const lines = get("access_log").trimEnd().split("\n");
        assert.equal(lines.length,2000);
        emit("workspace/access-1.log",lines.slice(0,1000).join("\n")+"\n");
        emit("workspace/access-2.log",lines.slice(1000).join("\n")+"\n");
      } else if (key === "bank-trans-filter") {
        emit("workspace/bank_transactions.csv",get("data/bank_transactions.csv"));
        // 上游在 Python 测试中以数组字面量列出预期交易，只读取数据。
        const literal = get("tests/test_outputs.py").match(/EXPECTED = (\[[\s\S]+?\n\s*\])/)[1];
        const rows = JSON.parse(literal.replace(/,\s*([}\]])/g,"$1"));
        emit("cases.json",json(rows));
      } else {
        for (const f of ["employees.csv","departments.csv","projects.csv"]) emit("workspace/"+f,get(f));
        emit("workspace/schema.json",json(JSON.parse(get("schema.json"))));
      }
    }
  }
}
for (const [relative,data] of output) {
  const path = join(base,relative);
  if (mode === "--write") {
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,data);
  } else assert.equal(readFileSync(path,"utf8"),data,relative);
}
console.log(raw.size+" verified source files, "+output.size+" "+(mode ? "written" : "matched")+" files");
