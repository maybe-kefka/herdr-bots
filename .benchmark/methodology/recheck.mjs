import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { digest } from "../lib/grader.mjs";
import { evaluate } from "./evaluate.mjs";
import { job } from "./jobs.mjs";
import { report, seeds } from "./experiment.mjs";
import { clean, hashTree, restore, runs, scenario, snapshot, temporary, validName } from "./workspace.mjs";

// 用归档的字节重建工作目录，隔离解析声明，并复判实际交付。不会执行生成的脚本或发模型请求。
export async function recheck(id,root=runs) {
  const {meta,rows}=report(id,root);
  const study=scenario(meta.scenario);
  const states=new Map(),seen=new Set(),changes=[],revisions=[];
  let designs=0,graded=0;
  for(const row of rows) {
    const key=row.repeat+"/"+row.arm,tag=key+"/"+row.round;
    const state=states.get(key)??{};
    if (!validName(row.arm) || !meta.arms.some(a=>a.name===row.arm) ||
        !Number.isInteger(row.repeat)||row.repeat<1||row.repeat>meta.repeat||
        !Number.isInteger(row.round)||row.round<1||row.round>meta.rounds||seen.has(tag))
      throw Error("Invalid or duplicate design record");
    seen.add(tag);
    const round=study.rounds[row.round-1],out=join(root,id,tag);
    if(!row.review)continue;
    const files=snapshot(join(out,"workspace"));
    if(hashTree(files)!==row.workspaceHash)throw Error("Design snapshot mismatch: "+tag);
    const dir=temporary();
    try {
      restore(dir,new Map([...files,...seeds(round)]));
      const {summary}=evaluate({dir,files,round,arm:row.arm,before:state.files??new Map(),previous:state.review});
      if(!isDeepStrictEqual(JSON.parse(JSON.stringify(summary)),row.review)){
        changes.push(tag+"/design");
        for (const check of summary.checks) {
          const original=row.review.checks.find(c=>c.label===check.label);
          if (original?.pass!==check.pass) revisions.push({tag,label:check.label,original:original?.pass,current:check.pass});
        }
      }
      designs++;
      states.set(key,{files,review:summary});
    } finally {clean(dir);}
    const submissions={},evidence=snapshot(out);
    for(const result of row.work) {
      if(!result.outputHash)continue;
      if(!round.jobs.includes(result.id))throw Error("Unknown probe");
      const probe=await job(result.id,submissions);
      const bytes=evidence.get(result.id+".txt");
      if(!bytes || digest(bytes)!==result.outputHash)throw Error("Submission mismatch: "+tag+"/"+result.id);
      const answer=bytes.toString();
      submissions[result.id]=answer;
      const target=temporary();
      try {
        const restored=result.submissionHash?snapshot(join(out,result.id+".submission")):new Map(probe.files);
        if(result.submissionHash) {
          if(hashTree(restored)!==result.submissionHash || !bytes.equals(restored.get(probe.output)))throw Error("Submission mismatch: "+tag);
        } else if(probe.output)restored.set(probe.output,bytes);
        restore(target,restored);
        const scored=probe.judge(target,answer);
        if((probe.hash??hashTree(probe.files))!==result.probe || !isDeepStrictEqual(scored.checks,result.checks) ||
           (result.status==="pass")!==scored.pass)changes.push(tag+"/"+result.id);
        graded++;
      } finally {clean(target);}
    }
  }
  const unavailable=meta.maxSessions-designs-graded;
  return {id,designs,graded,unavailable,changes,revisions};
}
