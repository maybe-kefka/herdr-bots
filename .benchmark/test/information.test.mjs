import test from "node:test"
import assert from "node:assert/strict"
import {desk,designer,parseDesign,plan,domains,situations} from "../methodology/information/study.mjs"
import {verify} from "../methodology/information/replay.mjs"
import {brief,ticket,transferDomains} from "../methodology/information/scenarios.mjs"

import {runStudy} from "../methodology/information/run.mjs"

const json=JSON.stringify
const role={instructions:"按职责检查",always:[]}
test("role sessions use fresh messages and a traceable bounded schedule",async()=>{
  let n=0
  const saved=[]
  const ask=async(messages)=>{
    const receipt=text=>({text,id:String(++n),elapsedMs:1,usage:{}})
    if(messages[0].content.includes("为团队设计"))return receipt(json(role))
    assert.equal(messages.length,2)
    assert(!messages[0].content.includes("Choose a team and make the first handoff"))
    return receipt(json({result:"?",owner:""}))
  }
  const save=row=>saved.push(structuredClone(row))
  assert.equal((await runStudy({ask,save})).execute,false)
  assert.equal(n,0)
  const study=await runStudy({execute:true,repeats:1,ask,save})
  assert.equal(study.requests,42)
  assert.equal(verify(await runStudy({repeats:1}),study.results).jobs,36)
  const transfer=await runStudy({execute:true,panel:"transfer",repeats:1,ask,save:()=>{}})
  assert.equal(verify(await runStudy({panel:"transfer",repeats:1}),transfer.results).jobs,36)
  const changed=structuredClone(transfer.results)
  changed[0].jobs[0].steps[0].hash="other"
  const meta=await runStudy({panel:"transfer",repeats:1})
  assert.throws(()=>verify(meta,changed),/Evidence mismatch/)
  assert.throws(()=>verify(meta,transfer.results.slice(1)),/roster/)
  assert.equal(meta.materials.current,plan().materials.candidate)
  assert.equal(saved.filter(s=>s.jobs.length===6).length,6)
  assert.equal(study.results.flatMap(r=>r.jobs).filter(j=>!j.pass).length,36)
  const broken=await runStudy({execute:true,repeats:1,ask:async()=>({text:"?",id:"test",elapsedMs:1}),save})
  assert.equal(broken.requests,6)
  assert(broken.results.every(r=>r.invalid==="invalid-design"&&!r.jobs.length))
})
test("role design comparison changes only the guidance, with separate opaque case desks",()=>{
  const p=plan()
  assert.equal(p.rows.length,18)
  assert.equal(p.jobs,108)
  assert.equal(p.maxRequests,450)
  assert.notEqual(p.materials.current,p.materials.candidate)
  assert.equal(new Set(p.rows.map(json)).size,18)
  assert.throws(()=>plan(0))
  for(const domain of domains){
    const [a,b]=["current","candidate"].map(k=>designer(domain,k))
    assert.deepEqual(a[1],b[1])
    assert(b[0].content.startsWith(a[0].content))
    assert.deepEqual(parseDesign(domain,json(role)),role)
    for(const always of [["private","private"],["none"],["constructor"],null])
      assert.throws(()=>parseDesign(domain,json({...role,always})))
    const d=desk(domain,1,role)
    assert(!d.messages[0].content.includes("Decide what each role needs to know"))
    assert.throws(()=>d.step(json({get:["__proto__"]})))
    assert.throws(()=>d.step(json({get:["private"],result:"HOLD"})))
  }
})
test("all tickets accept minimal evidence and reject wrong or merely lucky actions",()=>{
  for(const domain of [...domains,...transferDomains])for(const i of situations.keys()){
    const {required,result,owner}=ticket(domain,i)
    const value=json({result,owner})
    const d=desk(domain,i,role)
    for(const k of required)assert.equal(d.step(json({get:[k]})),null)
    const row=d.step(value)
    assert(row.strict)
    assert.equal(row.turn,1+required.length)
    assert.throws(()=>d.step(value))
    assert(!desk(domain,i,role).step(json({result:"?",owner})).pass)
    if(required.length)assert(!desk(domain,i,role).step(value).pass)
    if(owner)assert(!desk(domain,i,{...role,always:required}).step(json({result,owner:""})).pass)
    const wrong=desk(domain,i,{...role,always:["private",...required]})
    assert.match(wrong.messages[1].content,/无权访问/)
    assert(!wrong.step(value).pass)
    const extra=Object.keys(brief(domain).catalog).find(k=>k!=="private"&&!required.includes(k))
    const full=desk(domain,i,{...role,always:[...required,extra]}).step(value)
    assert(full.pass&&!full.strict)
    if(required.length===2){
      const both=desk(domain,i,role)
      both.step(json({get:required}))
      const parallel=both.step(value)
      assert(parallel.pass&&!parallel.strict&&parallel.trace[1].premature)
    }
  }
})
test("unused optional sources, repeated lookups and the lookup limit are observable",()=>{
  const d=desk("copy",0,role)
  for(let i=0;i<3;i++)d.step(json({get:["catalogue"]}))
  assert.deepEqual(d.trace.map(t=>t.why),["extra","repeat","repeat"])
  assert.throws(()=>d.step(json({get:["catalogue"]})))
  assert(!d.step(json({result:"展期至5月8日。",owner:""})).strict)
})
