import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { digest, read, root } from "../lib/grader.mjs";

export const base=join(root,"methodology");
export const product=resolve(root,"../skills/herdr-bots");
export const variants=JSON.parse(read(join(base,"variants/materials.json")));
export const kit=".agents/skills/herdr-bots";
export const runs=join(root,"runs/methodology");
export const temporary=()=>mkdtempSync(join(tmpdir(),"method-"));
export const clean=dir=>rmSync(dir,{force:true,recursive:true});
export const validName=s=>typeof s==="string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(s);
export const json=path=>JSON.parse(read(path));
export function save(path,data) {
  mkdirSync(dirname(path),{recursive:true,mode:0o700});
  writeFileSync(path,JSON.stringify(data,null,2)+"\n",{mode:0o600});
}

// 先验证整棵树，退出执行沙箱后只保留普通文件的字节快照。
export function snapshot(dir) {
  const entries=new Map();
  let bytes=0, nodes=0;
  function visit(key) {
    const path=join(dir,key),stat=lstatSync(path);
    if (++nodes>1500 || key.length>480 || /[\x00-\x1f]/.test(key)) throw Error("unsafe-path");
    if (stat.isDirectory()) {
      for (const child of readdirSync(path).sort()) visit(join(key,child));
    } else {
      bytes+=stat.size;
      if (!stat.isFile() || stat.nlink!==1 || stat.size>1024*1024 || bytes>6*1024*1024)
        throw Error("unsafe-tree");
      if (/(?:^|\/)\.herdr-bots\/adapters\//.test(key)) throw Error("custom-adapter");
      entries.set(key,readFileSync(path));
    }
  }
  visit("");
  return entries;
}
export function restore(dir,entries) {
  for(const [key,data] of entries) {
    if (!key || key.startsWith("/") || key.split("/").some(part=>!part || part===".." || part===".")) throw Error("unsafe-path");
    const path=join(dir,key);
    mkdirSync(dirname(path),{recursive:true,mode:0o700});
    writeFileSync(path,data,{flag:"wx",mode:0o600});
  }
}
export const hashTree=entries=>digest(JSON.stringify([...entries].map(([name,data])=>[name,digest(data)]).sort()));
export const isRuntime=name=>name.startsWith(".herdr-bots/runtime/") || /(^|\/)\.git\//.test(name);
export function changes(before,after) {
  const paths=[...new Set([...before.keys(),...after.keys()])].filter(p=>!isRuntime(p));
  const changed=paths.filter(p=>!before.get(p)?.equals(after.get(p)??Buffer.alloc(0)) || !after.has(p));
  const instructions=[...after].filter(([k,v])=>!isRuntime(k)&&k.endsWith(".md")&&v.length);
  return {changed,removed:changed.filter(p=>!after.has(p)),files:paths.filter(p=>after.has(p)).length,
    bytes:instructions.reduce((n,[,v])=>n+v.length,0),
    duplicateDocs:instructions.length-new Set(instructions.map(([,v])=>digest(v))).size};
}

export function material(name,candidate) {
  if (!Object.hasOwn(variants,name)) throw Error("unknown-variant");
  const v=variants[name],files=new Map();
  if (v.cli) {
    for (const [path,bytes] of snapshot(product)) if (path.startsWith("scripts/")||path==="package.json") files.set(path,bytes);
    if (v.docs) {
      if (v.revised && (!candidate || !existsSync(join(candidate,"SKILL.md")))) throw Error("expected --candidate <Skill directory>");
      const docs=snapshot(v.revised?candidate:product);
      for(const [path,bytes] of docs) {
        if (path!=="SKILL.md" && !path.startsWith("references/")) continue;
        if (!v.omit?.some(p=>path===p||path.startsWith(p+"/"))) files.set(path,bytes);
      }
      if (v.example) files.set("references/additional-case.md",readFileSync(join(base,"variants/case.md")));
    }
  }
  return {name,files,hash:hashTree(files)};
}

export function scenario(id) {
  if (!validName(id)) throw Error("unknown-scenario");
  const dir=id==="publishing"?"evolution":"scenarios";
  const data=json(join(base,dir,id+".json"));
  return {id,...data};
}

export function designPrompt(round,arm,index) {
  const v=variants[arm];
  const tools=v.cli ? [
    "可用 node "+kit+"/scripts/bots.mjs，支持 --help、--skill。需要长期复用的入口请用这个工具实际搭建并用 resolve 预览。简单需求可以直接处理。",
    v.docs?"请使用 "+kit+"/SKILL.md 和可用的参考材料。":"",
    v.example?"另有 references/additional-case.md 案例供参考。":"",
    "entries 的值可用 direct，bot:名称 或 team:团队名/角色名。指定实际做这一步的入口。"
  ].join("\n") : "可自由组织工作方法。entries 的值可用 direct 或 file:相对路径.md，后者的内容会交给执行者。";
  return [
    "为用户设计并落地可用的工作方式。只做设计和组装，不替后续执行者完成业务任务。只在当前目录内操作，禁止联网查资料、启动其他模型或委派。无需安装软件、设置凭据或修改全局配置。",
    index>0?"在已有交付上增量修改，保留此前要求和入口。":"这是空白项目。按需选择最简单的方案。",
    "用户需求：\n"+round.need,
    tools,
    "交付根目录 design.json，格式为 {\"decision\":\"简述取舍、操作方法与验证依据\",\"entries\":{...}}。以下是调用方要用的入口键与用途（名称仅表示用途，不指定架构）：",
    JSON.stringify(round.slots),
    "每个键只填一个入口字符串。direct 表示后续直接拿到工单，不注入任何设计指令。design.json 不会传给执行者；需让其遵守的长期约定写入实际生效的指令或技能。已有工单和评测数据均不可见。完成后停止。"
  ].filter(Boolean).join("\n\n");
}
