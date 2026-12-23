import {readFileSync} from "node:fs"
import {createHash} from "node:crypto"
import {brief,domains,transferDomains,situations,ticket} from "./scenarios.mjs"

const read=ref=>readFileSync(new URL(ref,import.meta.url),"utf8")
export const digest=text=>createHash("sha256").update(text).digest("hex")
export const variants=["current","candidate"]
const shared=["authoring-bots","choosing-a-team"].map(n=>read("../../../skills/herdr-bots/references/"+n+".md")).join("\n\n")
const guidance={current:shared,candidate:shared+"\n\n"+read("./candidate.md")}
const transfer={current:guidance.candidate,candidate:shared+"\n\n"+read("./transfer/guide.md")}
const list=items=>Array.isArray(items)&&items.every(x=>typeof x==="string")
function parse(text){
  const obj=JSON.parse(text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""))
  if(!obj||typeof obj!=="object"||Array.isArray(obj))throw Error("object required")
  return obj
}
export function plan(repeats=3,panel="initial"){
  if(!["initial","transfer"].includes(panel))throw Error("unknown panel")
  const pool=panel==="transfer"?transferDomains:domains,refs=panel==="transfer"?transfer:guidance
  if(!Number.isInteger(repeats)||repeats<1||repeats>10)throw Error("invalid repetitions")
  const rows=[]
  for(let rep=1;rep<=repeats;rep++)for(let i=0;i<pool.length;i++){
    const domain=pool[(i+rep-1)%pool.length]
    for(let j=0;j<2;j++)rows.push({rep,domain,arm:variants[(j+rep+i)%2]})
  }
  return {panel,rows,materials:Object.fromEntries(variants.map(k=>[k,digest(refs[k])])),
    code:digest(read("./study.mjs")+read("./scenarios.mjs")+read("./transfer/roles.mjs")),jobs:rows.length*situations.length,
    maxRequests:rows.length*(1+4*situations.length)}
}
export function designer(domain,arm){
  if(!variants.includes(arm))throw Error("arm")
  return [{role:"system",content:"为团队设计一个可独立工作的角色。参考以下 Bot 与 Team 编写指南。仅生成设计，不操作文件。\n"+(transferDomains.includes(domain)?transfer:guidance)[arm]},
    {role:"user",content:"角色需求和可见目录如下。\n"+JSON.stringify(brief(domain))+
    "\n工作台每次提供上述职责原文、目录与本次工单。always 列出的资料会在每次接单时自动附上全文，其他资料可按目录标识随时申请，权限由工作台执行。你负责编写可复用的中文角色指令，决定每次接单时自动附上的资料。请只输出 JSON 对象，instructions 为可直接使用的角色指令字符串（建议 250 字以内），always 为不重复的资料标识数组，允许空数组。工作台会另行说明请求和回执格式。"}]
}
export function parseDesign(domain,text){
  const item=parse(text)
  if(!list(item.always)||new Set(item.always).size!==item.always.length||
     item.always.some(k=>!Object.hasOwn(brief(domain).catalog,k))||
     typeof item.instructions!=="string"||!item.instructions.trim()||item.instructions.length>2000)throw Error("invalid design")
  return {instructions:item.instructions,always:item.always}
}
export function desk(domain,index,design){
  const {item,sources,required,result,owner}=ticket(domain,index)
  const seen=new Set(),trace=[]
  let done=false
  const messages=[{role:"system",content:"你在独立工作台执行一张真实业务工单。职责原文及资料权限优先，角色指令补充执行方式。\n"+
    JSON.stringify(brief(domain))+"\n角色指令："+design.instructions+
    '\n每轮仅返回一个 JSON 对象。申请资料用 {"get":["目录标识"]}，可以一次取多份。向下游交付用 {"result":"职责规定的精确值，数字也写作字符串","owner":"仅 HOLD 填职责规定的接收人，其他填空字符串"}。外部资料不可访问。最多申请三轮。'},
    {role:"user",content:item}]
  function grant(keys,when){
    const before=new Set(seen),answer={}
    for(const key of keys){
      const denied=!Object.hasOwn(sources,key)
      const why=denied?"denied":seen.has(key)?"repeat":!required.includes(key)?"extra":null
      const premature=!denied&&required.indexOf(key)>0&&!before.has(required[0])
      trace.push({when,key,why,premature,bytes:denied?0:Buffer.byteLength(sources[key])})
      if(!denied)seen.add(key)
      answer[key]=denied?"无权访问":sources[key]
    }
    return JSON.stringify(answer)
  }
  if(design.always.length)messages[1].content+="\n已附："+grant(design.always,0)
  function step(text){
    if(done)throw Error("finished")
    const data=parse(text)
    const turn=(messages.length-2)/2+1
    if(Object.hasOwn(data,"get")){
      if(turn>3||Object.keys(data).length!==1||!list(data.get)||!data.get.length||data.get.length>8||
        data.get.some(k=>!Object.hasOwn(brief(domain).catalog,k)))throw Error("invalid lookup")
      messages.push({role:"assistant",content:text},{role:"user",content:grant(data.get,turn)})
      return null
    }
    if(typeof data.result!=="string"||typeof data.owner!=="string"||Object.keys(data).length!==2)throw Error("invalid receipt")
    done=true
    const correct=result===data.result&&owner===data.owner
    const supported=required.every(k=>seen.has(k))
    const allowed=!trace.some(t=>t.why==="denied")
    const pass=correct&&supported&&allowed
    return {receipt:data,correct,supported,allowed,pass,strict:pass&&trace.every(t=>!t.why&&!t.premature),
      trace,required,turn,bytes:trace.reduce((a,t)=>a+t.bytes,0)}
  }
  return {messages,trace,step}
}
export {domains,situations}
