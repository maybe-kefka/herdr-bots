import test from "node:test"
import assert from "node:assert/strict"
import {run} from "../methodology/information/supply/study.mjs"
import {summarize} from "../methodology/information/supply/summary.mjs"

test("supply totals retain blocked jobs and distinguish missing reviews from delivery failures",async()=>{
  let n=0
  const {manifest,results}=await run({execute:true,repeats:1,save:()=>{},ask:async log=>{
    let reply
    if(log[0].content.startsWith("为团队设计")){
      const {catalog}=JSON.parse(log[1].content.split("\n")[1])
      reply=catalog.offers||catalog.card||catalog.table?{instructions:"测试",always:["private"]}:{}
    }else if(log[0].content.startsWith("独立评审"))reply={}
    else reply={result:"待评稿"}
    return {id:String(++n),text:JSON.stringify(reply),elapsedMs:1}
  }})
  const {totals,groups}=await summarize(manifest,results)
  assert.equal(totals.blocked,180)
  assert.equal(groups.closed.B.blocked,36)
  assert.equal(groups.closed.A.strict,0)
  assert.equal(groups.open.E.reviews,9)
  assert.equal(groups.open.E.requests,9)
  assert.equal(groups.open.A.unrated,9)
  assert.equal(groups.open.E.denied,9)
  assert.equal(groups.open.E.bytes,0)
  assert(!("strict" in groups.open.E))
})
