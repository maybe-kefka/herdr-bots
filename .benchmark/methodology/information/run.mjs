import {desk,designer,parseDesign,plan,situations,digest} from "./study.mjs"
import {readFileSync} from "node:fs"
import {pathToFileURL} from "node:url"

export function preview(repeats=3,panel="initial") {
  return {...plan(repeats,panel),runner:digest(readFileSync(new URL(import.meta.url))),execute:false}
}

// 只保存协议消息和显式计量字段。外部连接器维护鉴权、路由及其回执。
export async function runStudy({execute=false,repeats=3,panel="initial",concurrency=4,ask,save}={}){
  const manifest=preview(repeats,panel)
  if(!execute)return manifest
  if(!Number.isInteger(concurrency)||concurrency<1||concurrency>6||!ask||!save)throw Error("invalid execution settings")
  const todo=[...manifest.rows],results=[]
  let requests=0,failed=false
  async function worker(){
    while(todo.length&&!failed){
      const task=todo.shift()
      const row={...task,design:null,steps:[],jobs:[]}
      const query=async(messages,steps)=>{
        if(failed||++requests>manifest.maxRequests)throw Error("stopped")
        const hash=digest(JSON.stringify(messages))
        const {text,usage,elapsedMs,id}=await ask(structuredClone(messages))
        if(typeof text!=="string"||typeof id!=="string"||!Number.isFinite(elapsedMs))throw Error("invalid provider receipt")
        steps.push({hash,text,id,elapsedMs,usage})
        return text
      }
      try{
        const raw=await query(designer(task.domain,task.arm),row.steps)
        try{row.design=parseDesign(task.domain,raw)}catch{row.invalid="invalid-design"}
        await save(row)
        if(row.design)for(let i=0;i<situations.length;i++){
          const ix=(i+row.rep-1)%situations.length
          const run=desk(task.domain,ix,row.design)
          const job={situation:situations[ix],steps:[]}
          for(let j=0;j<4;j++){
            const reply=await query(run.messages,job.steps)
            try{
              const result=run.step(reply)
              if(result){Object.assign(job,result);break}
            }catch{Object.assign(job,{invalid:"protocol",trace:run.trace,pass:false,strict:false});break}
          }
          row.jobs.push(job)
          await save(row)
        }
        results.push(row)
      }catch(error){failed=true;throw error}
    }
  }
  const workers=await Promise.allSettled(Array.from({length:concurrency},worker))
  const error=workers.find(w=>w.status==="rejected"&&w.reason?.message!=="stopped")??workers.find(w=>w.status==="rejected")
  if(error)throw error.reason
  return {results,requests}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length>3)throw Error("Preview only. Supply ask and save to runStudy for an authorized experiment.")
  console.log(JSON.stringify(preview(3,process.argv[2]),null,2))
}
