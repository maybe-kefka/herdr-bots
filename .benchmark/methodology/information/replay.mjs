import {isDeepStrictEqual as same} from "node:util"
import {designer,parseDesign,desk,digest,situations} from "./study.mjs"
import {preview} from "./run.mjs"

function requireMatch(value,expected,scope) {
  if(!same(value,expected))throw Error("Evidence mismatch: "+scope)
}

export function replay(row) {
  const {domain,arm,rep,steps,jobs}=row
  const key=[domain,arm,rep].join("/")
  requireMatch(steps.length,1,key)
  requireMatch(steps[0].hash,digest(JSON.stringify(designer(domain,arm))),key)
  let design
  try{design=parseDesign(domain,steps[0].text)}catch{
    requireMatch([row.invalid,row.design,jobs],["invalid-design",null,[]],key)
    return
  }
  requireMatch(row.design,design,key)
  requireMatch(jobs.length,situations.length,key)
  for(const [i,job] of jobs.entries()){
    const ix=(i+rep-1)%situations.length
    const {situation,steps:turns,...stored}=job
    const name=key+"/"+situation
    requireMatch(situation,situations[ix],name)
    const d=desk(domain,ix,design)
    let result=null
    for(const step of turns) {
      if(result)throw Error("Extra step: "+name)
      requireMatch(step.hash,digest(JSON.stringify(d.messages)),name)
      try{result=d.step(step.text)}
      catch{result={invalid:"protocol",trace:d.trace,pass:false,strict:false}}
    }
    requireMatch(stored,result,name)
  }
}
export function verify(manifest,rows) {
  const expected=preview(manifest.rows.length/6,manifest.panel)
  for(const k of ["panel","rows","materials","code","runner","jobs","maxRequests"])
    requireMatch(manifest[k],expected[k],k)
  const tag=({domain,rep,arm})=>[domain,rep,arm].join("/")
  requireMatch(rows.map(tag).sort(),expected.rows.map(tag).sort(),"roster")
  for(const row of rows)replay(row)
  const jobs=rows.flatMap(r=>r.jobs)
  return {designs:rows.length,invalid:rows.filter(r=>r.invalid).length,jobs:jobs.length,
    requests:rows.length+jobs.reduce((a,t)=>a+t.steps.length,0)}
}
