import { existsSync, readdirSync } from "node:fs";
import { digest, read } from "./grader.mjs";
import { join } from "node:path";

export function summarize(manifest, trials) {
  const subjects = new Set(manifest.subjects.map(s=>s.name));
  const tasks = new Set(manifest.tasks.map(t=>t.id));
  const results = new Map();
  const key = (task, round, subject) => JSON.stringify([task, round, subject]);
  for (const {task, round, subject, status} of trials) {
    const id = key(task, round, subject);
    if (!subjects.has(subject) || !tasks.has(task) || !Number.isInteger(round) ||
        round<1 || round>manifest.repeat || results.has(id) ||
        !["pass","fail","error","interrupted","timeout","output-limit","tool-unavailable"].includes(status))
      throw Error("Invalid or duplicate trial record");
    results.set(id, status);
  }
  const groups = manifest.subjects.map(({name}) => {
    const rows = trials.filter(x => x.subject === name);
    const passed = rows.filter(x => x.status === "pass");
    const failures = rows.filter(x => x.status === "fail");
    const groups = manifest.tasks.map(({id})=>rows.filter(x=>x.task===id))
      .filter(g => g.length === manifest.repeat && g.every(x=>["pass","fail"].includes(x.status)));
    const times = passed.map(x=>x.elapsedMs).filter(Number.isFinite).sort((a,b)=>a-b);
    const mid = Math.floor(times.length/2);
    const medianMs = times.length ? (times[mid]+times[times.length-1-mid])/2 : null;
    const domains = {};
    for (const t of manifest.tasks) {
      const value = domains[t.domain] ??= {passed:0,attempted:0};
      value.passed += passed.filter(x=>x.task===t.id).length;
      value.attempted += rows.filter(x=>x.task===t.id).length;
    }
    const reviews = rows.filter(x=>x.review);
    const sum = key => reviews.reduce((total,row)=>total+row.review[key],0);
    const review = reviews.length ? {
      graded: reviews.length, hits:sum("hits"), expected:sum("expected"), reported:sum("reported"),
      precision:sum("reported") ? sum("hits")/sum("reported") : null, recall:sum("hits")/sum("expected"),
    } : undefined;
    const totals = {};
    for (const row of rows) {
      for (const [key,n] of Object.entries({...row.usage, tools:row.tools}))
        if (Number.isFinite(n)) totals[key] = (totals[key] ?? 0)+n;
    }
    return {
      name, domains, review, attempted:rows.length, passed:passed.length, failed:failures.length,
      timeouts:rows.filter(x=>x.status==="timeout").length,
      errors:rows.filter(x=>!["pass","fail","timeout"].includes(x.status)).length,
      completeTasks:groups.length, any:groups.filter(g=>g.some(x=>x.status==="pass")).length,
      all:groups.filter(g=>g.every(x=>x.status==="pass")).length, medianMs, totals,
    };
  });
  const pairs = [];
  for (const other of groups.slice(1)) {
    const baseline = groups[0].name;
    const tally = { baseline, other:other.name, both:0, baselineOnly:0, otherOnly:0, neither:0, missing:0 };
    for (const {id} of manifest.tasks) for (let r=1;r<=manifest.repeat;r++) {
      const match = name => results.get(key(id, r, name));
      const a = match(baseline), b = match(other.name);
      if (![a,b].every(v=>["pass","fail"].includes(v))) tally.missing++;
      else if (a==="pass") b==="pass" ? tally.both++ : tally.baselineOnly++;
      else b==="pass" ? tally.otherOnly++ : tally.neither++;
    }
    pairs.push(tally);
  }
  return { planned:manifest.tasks.length*manifest.subjects.length*manifest.repeat, recorded:trials.length, groups, pairs };
}

export function trialSet(manifest) {
  const { grader, runner, tasks, repeat } = manifest;
  return digest(JSON.stringify({grader,runner,tasks,repeat})).slice(0,12);
}

export function history(runs) {
  if (!existsSync(runs)) return [];
  const entries = readdirSync(runs,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name).sort();
  return entries.flatMap(id => {
    const dir = join(runs,id);
    if (!existsSync(join(dir,"manifest.json")) || !existsSync(join(dir,"trials.jsonl"))) return [];
    const meta = JSON.parse(read(join(dir,"manifest.json")));
    const summary = summarize(meta,readTrials(dir));
    return summary.groups.map(g => ({
      id, set:trialSet(meta), name:g.name, passed:g.passed, attempted:g.attempted,
      planned:meta.tasks.length*meta.repeat, errors:g.errors, timeouts:g.timeouts, medianMs:g.medianMs,
    }));
  });
}

function readTrials(dir) {
  return read(join(dir,"trials.jsonl")).split("\n").filter(Boolean).map(line=>JSON.parse(line));
}

export function report(dir, json) {
  const meta = JSON.parse(read(join(dir,"manifest.json")));
  const trials = readTrials(dir);
  const summary = summarize(meta,trials);
  if (json) console.log(JSON.stringify({ ...meta, summary, trials },null,2));
  else {
    console.log(`${meta.id} · set ${trialSet(meta)} · ${summary.recorded}/${summary.planned} trials · ${meta.repeat} per task`);
    for (const g of summary.groups) {
      console.log(`${g.name}   pass ${g.passed}/${g.attempted}   fail ${g.failed}   timeout ${g.timeouts}   error ${g.errors}   median (pass) ${g.medianMs ?? "—"} ms`);
      console.log(`  Complete tasks: any pass ${g.any}/${g.completeTasks}, all pass ${g.all}/${g.completeTasks}`);
      if (g.review) console.log("  Review: "+g.review.hits+" hits / "+g.review.expected+" defects / "+g.review.reported+" reports");
      if (Object.keys(g.totals).length) console.log("  Reported usage: " + JSON.stringify(g.totals));
    }
    for (const p of summary.pairs)
      console.log(`  Both pass ${p.both} · ${p.baseline} only ${p.baselineOnly} · ${p.other} only ${p.otherOnly} · both fail ${p.neither} · unpaired ${p.missing}`);
    for (const t of trials.filter(x=>x.status!=="pass")) {
      console.log(`  ${t.task} #${t.round} ${t.subject}: ${t.status} ${t.checks?.filter(c=>!c.pass).map(c=>c.label).join(", ") ?? ""}`);
    }
  }
  return summary;
}
