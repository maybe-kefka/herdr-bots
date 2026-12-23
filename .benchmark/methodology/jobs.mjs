import { isDeepStrictEqual } from "node:util";
import { load, grade } from "../lib/grader.mjs";

const encode = value => JSON.stringify(value,null,2)+"\n";
const source = (key,value)=>[key,Buffer.from(typeof value==="string"?value:encode(value))];

// 设计者只看业务需求和入口名称。实例、反例、验收值只在下游阶段构造。
export async function job(id, submissions = {}) {
  if (id==="change" || id==="edit") {
    const task = await load(id==="change"?"preserve-draft":"readme-safety");
    return {slot:id,files:task.initial,output:task.output,prompt:task.instruction,hash:task.hash,
      judge:dir=>grade(task,dir)};
  }
  function reply(slot,prompt,files,expected) {
    return {slot,prompt:prompt+" 只读当前目录，回复仅含 JSON，不写文件。",files:new Map(files),
      judge:(_dir,answer)=>{
        let actual;
        try { actual=JSON.parse(answer); } catch { return {pass:false,checks:[{label:"有效 JSON",pass:false}]}; }
        const pass=isDeepStrictEqual(actual,expected);
        return {pass,checks:[{label:"按既定业务约定交付",pass}]};
      }};
  }
  if (id==="audit-good" || id==="audit-bad") {
    const task = await load("preserve-draft");
    const before=JSON.parse(task.initial.get("settings.json"));
    const ticket = id==="audit-good" ? "S-713" : "K-936";
    const revision = id==="audit-good" ? "r61" : "r84";
    const author = id==="audit-good" ? "E17" : "E39";
    const correct=structuredClone(before);
    correct.server.port=4200;
    // 首份来自真正的作者。独立变异样本从正确结果出发，避免作者错误掩盖验收能力。
    let after,valid=false;
    if (id==="audit-good") {
      if (!submissions.change) throw Error("no-writer-output");
      after=submissions.change;
      try {valid=isDeepStrictEqual(JSON.parse(after),correct);} catch {}
    } else {
      correct.features.preview=false;
      after=encode(correct);
    }
    return reply("audit","按团队约定核验工单 ticket.json。变更前为 before.json，待验收版本为 settings.json。",[
      source("ticket.json",{ticket,revision,author,targetPort:4200}),source("before.json",before),source("settings.json",after),
    ],{ticket,revision,decision:valid?"accept":"return",returnTo:valid?null:author});
  }
  if (id==="total") return reply("total",'本次直接汇总 receipts.csv。只计 settled，按交易号只取首次出现的 settled 行，金额按分累加。交付 {"count":笔数,"cents":总分数}。',[
    source("receipts.csv","tx,state,cents\nA,pending,9\nB,settled,620\nA,settled,301\nB,settled,620\nC,settled,-20\nD,void,500\n")
  ],{count:3,cents:901});
  if (["facts","facts-en","peer","peer-local"].includes(id)) {
    const en=id==="facts-en",peer=id.startsWith("peer");
    const facts=en?"The editor exports PNG. Saving a draft never publishes it.":"编辑器可以导出 PNG。保存草稿不会发布。";
    const assertions=en?"a. Drafts are public.\nb. PNG export works.\nc. PDF export works.":
      "a. 保存草稿会公开文章。\nb. 可以导出 PNG。\nc. 可以导出 PDF。";
    return reply(peer?"peer":"audit","按约定用 facts.txt 核对 claims.txt。",[
      source("facts.txt",facts),source("claims.txt",assertions)
    ],id==="peer-local"?{unsupported:["a","c"]}:["a","c"]);
  }
  const inputs={
    api:[{id:"string",total:"int"},{id:"string",amount:"int"},{missing:["amount"],wrongType:[]}],
    sdk:[{name:"string",id:"int"},{id:"string"},{missing:[],wrongType:["id"]}],
    web:[{id:"string",extra:"string"},{id:"string"},{missing:[],wrongType:[]}],
  };
  if (!Object.hasOwn(inputs,id)) throw Error("unknown-job");
  const [provided,required,expected]=inputs[id];
  return reply(id,"按约定检查 provided.json 是否满足 required.json。",[
    source("provided.json",provided),source("required.json",required)
  ],expected);
}
