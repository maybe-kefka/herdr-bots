import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { grade, load, read, root, suite } from "../lib/grader.mjs";

function submit(t,task) {
  const path = mkdtempSync(join(tmpdir(),"hb-public-"));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  cpSync(task.workspace,path,{recursive:true});
  return value=>{
    writeFileSync(join(path,task.output),value);
    return grade(task,path);
  };
}

test("every imported selection has a pinned source, a license and exactly one suite entry",async ()=>{
  const sources = JSON.parse(read(join(root,"upstream/sources.json")));
  const selected = [];
  for (const [name,spec] of Object.entries(sources)) {
    assert.match(spec.revision,/^[a-f0-9]{40}$/);
    assert.match(read(join(root,"upstream",name+".LICENSE")),/MIT License|Apache License/);
    assert.ok(Object.values(spec.files).every(h=>/^[a-f0-9]{64}$/.test(h)));
    const ids = (await suite(name)).map(t=>t.id);
    assert.deepEqual(ids,spec.selection.map(k=>name+"-"+String(k).replaceAll("_","-")));
    selected.push(...ids);
  }
  assert.deepEqual((await suite("public")).map(t=>t.id),selected);
  const local = (await suite("standard")).map(t=>t.id);
  assert.deepEqual((await suite("all")).map(t=>t.id),[...local,...selected].sort());
  assert.ok((await suite("smoke")).every(t=>local.includes(t.id)));
  const vectors = (await suite("exercism")).flatMap(t=>t.cases);
  assert.equal(vectors.length,130);
  assert.ok(vectors.every(([label,args])=>label && Array.isArray(args)));
});

test("changing any one of the 48 BBH targets loses exactly its own check",async t=>{
  for (const task of await suite("bbh")) {
    const check = submit(t,task);
    const {questions} = JSON.parse(task.initial.get("questions.json"));
    assert.equal(questions.length,8);
    assert.equal(task.cases.length,questions.length);
    for (const i of questions.keys()) {
      const answers = [...task.cases];
      answers[i] = "?";
      const result = check(JSON.stringify(answers));
      assert.equal(result.pass,false);
      assert.equal(result.checks.filter(c=>!c.pass).length,1);
    }
  }
});

test("each IFEval constraint rejects an isolated violation",async t=>{
  for (const [key,edits] of [
    [1107,[["job?","job,"],["******","*****"]]],
    [1305,[["P.P.S","PS"],["* Leo","Leo"]]],
    [1609,[["weekend","Sunday"],['"weekend',"weekend"],["\n\n","\n"]]],
    [1619,[["P.P.S","PS"],["[Beat]","[]"]]],
    [1705,[["P.P.S","PS"],["me.","me!"]]],
  ]) {
    const task = await load("ifeval-"+key), check = submit(t,task);
    const good = read(join(task.dir,"solution",task.output));
    assert.ok(check(good.replaceAll("\n","\r\n")).pass);
    for (const [from,to] of edits) assert.equal(check(good.replace(from,to)).pass,false,task.id+" "+from);
  }
});

test("the data tasks check the whole report, original strings and joined rows",async t=>{
  for (const [id,mutate] of [
    ["analyze-access-logs",text=>text.replace("2000","1000")],
    ["bank-trans-filter",text=>text.replace("BUS-30g01","BUS-30001")],
    ["organization-json-generator",text=>text.replace("D001-E001","D002-E001")],
  ]) {
    const task = await load("terminal-bench-"+id);
    const good = read(join(task.dir,"solution",task.output));
    assert.equal(submit(t,task)(mutate(good)).pass,false,id);
  }
});
