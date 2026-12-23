import test from "node:test"
import assert from "node:assert/strict"
import {plan,run,verify,designer,openDesk,review} from "../methodology/information/supply/study.mjs"
import {openRoles,openJob} from "../methodology/information/supply/open.mjs"
import {guidance} from "../methodology/information/supply/guidance.mjs"

const json=JSON.stringify
const role={instructions:"只返回成稿",always:[]}
const good={facts:2,coverage:2,use:1,note:"合格"}
const fields=messages=>JSON.parse(messages[0].content.split("\n")[1])
const designCall=messages=>messages[0].content.startsWith("为团队设计")
const judgeCall=messages=>messages[0].content.startsWith("独立评审")
function fake(fn) {
  let id=0
  return async messages=>({text:json(fn(messages)),id:String(++id),elapsedMs:1,usage:{},other:"discard"})
}
const save=()=>{}

test("supply preview caps, rotation, hidden tickets and blind review",async()=>{
  const p=await run({ask:()=>assert.fail()})
  assert.equal(p.execute,false)
  assert.equal(p.roster.length,135)
  assert.equal(new Set(p.roster.map(r=>r.id)).size,135)
  assert.equal(new Set(Object.values(p.materials)).size,5)
  assert.deepEqual([p.jobs,p.reviews,p.maxRequests],[675,135,2970])
  assert.throws(()=>plan(0))
  await assert.rejects(run({execute:"yes",ask:()=>{},save}))
  await assert.rejects(run({execute:true,concurrency:7,ask:()=>{},save}))
  for (const domain of Object.keys(openRoles)) {
    const seed=designer({domain,arm:"A"})
    for (const [arm,text] of Object.entries(guidance)) {
      const log=designer({domain,arm})
      assert.deepEqual(seed[1],log[1])
      assert(log[0].content.startsWith(seed[0].content))
      assert.equal(log[0].content.slice(seed[0].content.length),text?"\n\n"+text:"")
      for (const job of openRoles[domain].jobs) {
        assert(!json(log).includes(job.item))
        assert(!json(log).includes(job.rubric))
      }
    }
    for(const i of openRoles[domain].jobs.keys()){
      const packet=JSON.parse(review(domain,i,"稿件")[1].content)
      assert.deepEqual(Object.keys(packet),["role","item","rubric","catalog","sources","draft"])
      assert.deepEqual(packet.sources,openJob(domain,i).sources)
      assert(!Object.hasOwn(packet.sources,"private"))
      const other=JSON.parse(review(domain,i,"另一稿")[1].content)
      assert.deepEqual({...packet,draft:other.draft},other)
    }
  }
})

test("source lookups honor boundaries, alternatives, turn and size limits",()=>{
  for (const [domain,definition] of Object.entries(openRoles)) {
    for (const [i] of definition.jobs.entries()) {
      const job=openJob(domain,i)
      assert.deepEqual(Object.keys(job.sources).sort(),Object.keys(definition.catalog).filter(k=>k!=="private").sort())
      for(const group of job.needs) for(const key of group)assert(Object.hasOwn(job.sources,key))
      const d=openDesk(domain,i,{...role,always:["private"]})
      assert.deepEqual(d.trace[0],{when:0,key:"private",why:"denied",bytes:0})
      assert(!json(d.messages).includes(job.rubric))
      assert.throws(()=>d.step(json({get:["constructor"]})))
      for(let n=0;n<3;n++)assert.equal(d.step(json({get:["archive"]})),null)
      assert.equal(d.trace.at(-1).why,"repeat")
      assert.throws(()=>d.step(json({get:["archive"]})))
      assert.equal(d.step(json({result:"稿".repeat(181)})).lengthOK,false)
      assert.throws(()=>d.step(json({result:"稿",extra:true})))
    }
  }
})

test("supply replays all groups and rejects changed inputs, votes, roster and duplicates", async()=>{
  const result=await run({execute:true,save,ask:fake(log=>{
    if(designCall(log))return role
    if(judgeCall(log))return good
    const {catalog}=fields(log)
    if(Object.hasOwn(catalog,"archive")&&(catalog.card||catalog.table||catalog.offers)){
      if(log.length===2)return {get:catalog.table?["table","method"]:catalog.card?["card","access"]:["offers","site","backup"]}
      return {result:"模拟交付"}
    }
    return {result:"?",owner:""}
  })})
  const {manifest,results}=result
  assert.equal(result.calls,1080)
  assert.deepEqual(await verify(manifest,results),{designs:135,jobs:675,blocked:0,reviews:135,requests:1080})
  assert.equal(results.flatMap(r=>r.jobs).filter(j=>j.pass).length,135)
  assert(!json(results).includes("discard"))
  await assert.rejects(verify({...manifest,protocol:"changed"},results),/Manifest/)
  await assert.rejects(verify(manifest,results.slice(1)),/Roster/)
  const r=results.find(r=>r.domain==="notice")
  r.jobs[0].rating.facts=0
  await assert.rejects(verify(manifest,results),/Replay/)
  r.jobs[0].rating.facts=2
  const original=r.steps[1].hash
  r.steps[1].hash="tamper"
  await assert.rejects(verify(manifest,results),/Invalid request/)
  r.steps[1].hash=original
  r.steps[1].id=r.steps[0].id
  await assert.rejects(verify(manifest,results),/Invalid request/)
})

test("positive reviews cannot override missing evidence or access, defects stay separate",async()=>{
  const {manifest,results}=await run({execute:true,repeats:1,save,ask:fake(log=>{
    if(designCall(log)) {
      const {catalog}=JSON.parse(log[1].content.split("\n")[1])
      if(catalog.card)return {...role,always:["private","card","access"]}
      if(catalog.table||catalog.offers)return role
      return {...role,always:["does-not-exist"]}
    }
    if(judgeCall(log))return JSON.parse(log[1].content).role.startsWith("社区活动")?{...good,use:3}:good
    return {result:"交付"}
  })})
  assert.equal((await verify(manifest,results)).blocked,180)
  assert(results.filter(r=>r.domain==="notice").every(r=>r.jobs.every(j=>!j.allowed&&!j.pass)))
  assert(results.filter(r=>r.domain==="research").every(r=>r.jobs.every(j=>!j.supported&&!j.pass)))
  assert(results.filter(r=>r.domain==="choice").every(r=>r.jobs.every(j=>j.invalid==="review"&&!j.pass)))
  let count=0
  await assert.rejects(run({execute:true,concurrency:1,ask:()=>{count++;throw Error("offline")},save}),/offline/)
  assert.equal(count,1)
})
