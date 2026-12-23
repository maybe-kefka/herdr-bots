import {verify} from "./study.mjs"
import {openRoles} from "./open.mjs"
import {situations} from "../scenarios.mjs"

// 将预载、执行者主动申请和盲评分开计数。无效设计仍占计划分母。
export async function summarize(manifest,rows) {
  const totals=await verify(manifest,rows)
  const designs=rows.map(row=>{
    const {id,domain,rep,arm,design,jobs,steps}=row
    const open=Object.hasOwn(openRoles,domain)
    const planned=open?openRoles[domain].jobs.length:situations.length
    const work=steps.filter(t=>t.stage.startsWith("job-"))
    const trace=jobs.flatMap(j=>j.trace)
    return {id,domain,rep,arm,panel:open?"open":"closed",planned,blocked:planned-jobs.length,
      empty:design?.always.length===0?1:0,pass:jobs.filter(j=>j.pass).length,
      supported:jobs.filter(j=>j.supported).length,denied:trace.filter(t=>t.why==="denied").length,
      automatic:trace.filter(t=>!t.when).length,requested:trace.filter(t=>t.when).length,
      bytes:trace.reduce((sum,t)=>sum+t.bytes,0),repeated:trace.filter(t=>t.why==="repeat").length,
      requests:work.length,elapsedMs:work.reduce((sum,s)=>sum+s.elapsedMs,0),
      ...(open?{reviews:steps.filter(s=>s.stage.startsWith("review-")).length,
        unrated:jobs.filter(j=>j.invalid==="review").length}:
        {strict:jobs.filter(j=>j.strict).length,extra:trace.filter(t=>t.why==="extra").length,
          premature:trace.filter(t=>t.premature).length})}
  })
  const groups={open:{},closed:{}}
  for (const {id,domain,rep,arm,panel,...counts} of designs) {
    const group=groups[panel][arm]??={designs:0}
    group.designs++
    for (const [key,n] of Object.entries(counts)) group[key]=(group[key]??0)+n
  }
  return {totals,groups,designs}
}
