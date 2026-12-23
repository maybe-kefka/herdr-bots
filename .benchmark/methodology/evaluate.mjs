import { posix } from "node:path";
import { preview } from "./sandbox.mjs";
import { validName, changes } from "./workspace.mjs";
import { digest } from "../lib/grader.mjs";

const prefix="/work/";
const relative=path=>{
  if(!path?.startsWith(prefix)||path.split("/").includes("..")) throw Error("foreign-context");
  return path.slice(prefix.length);
};

const MAX_RULES_DEPS=64;
const MAX_RULES_DEPTH=16;
const MAX_RULES_BYTES=1024*1024;

function validRulePath(path) {
  if(typeof path!=="string" || !path || path.length>512) return false;
  if(/[\x00-\x1f\x7f\\]/.test(path)) return false;
  if(path.startsWith("/") || /^[A-Za-z]:/.test(path)) return false;
  const parts=path.split("/");
  if(parts.some(part=>!part || part==="." || part==="..")) return false;
  for(const part of parts) {
    const lower=part.toLowerCase();
    if(lower===".git" || lower===".herdr-bots" || lower===".benchmark" ||
       lower==="design.json" || lower.includes(".local.")) return false;
  }
  return true;
}

const NEGATION_SOURCE=String.raw`(?:不要|不得|不可|不能|无法|未能|尚未|未曾|未(?:读|使用|引用|包含|提供|加载|遵循|参考)|禁止|严禁|不允许|不准|不许可|拒绝|切勿|避免|无需|无须|不需要|忽略|跳过|无视|排除|替代|代替|(?<!不仅)不(?:要|得|可|能|读|使|包|含|提|供|放|附|载|加|作|用|把|将|执行|遵循|遵守|参考|参见|查看|引用|依赖)|勿|\b(?:do not|don't|does not|doesn't|did not|didn't|must not|mustn't|should not|shouldn't|would not|wouldn't|will not|won't|can not|cannot|can't|could not|couldn't|unable(?: to)?|forbidden|prohibit(?:ed)?|not allowed|not permitted|never|not|without|avoid|ignore|skip|instead of|no)\b)`;
const MENTION_SOURCE=String.raw`(?:示例|举例|例如|比如|占位|提到|提及|提到过|placeholder|for example|e\.g\.|example|mention(?:s|ed|ing)?)`;
const POSITIVE_SOURCES=[
  String.raw`读取|阅读|查阅|参见|参考|参照|遵循|遵守|遵照|执行|按照|依照|依据|使用|采用|沿用|引入|加载|载入|附上|附带|提供|放入|包含|纳入|收录|查看|核对|对照|按|(?<!意)见`,
  String.raw`\b(?:read|see|refer to|follow|consult|open|view|check|include|attach|append|provide|use|apply|load|per|according to|as (?:described|defined|specified) in)\b`
];
const hasNegation=text=>new RegExp(NEGATION_SOURCE,"i").test(text);
const normLabel=value=>value.trim().replace(/\s+/g," ").toLowerCase();
function positiveVerbs(sentence) {
  const verbs=[];
  for(const source of POSITIVE_SOURCES) {
    const re=new RegExp(source,"gi");
    for(const match of sentence.matchAll(re)) {
      const before=sentence.slice(Math.max(0,match.index-16),match.index);
      const negations=[...before.matchAll(new RegExp(NEGATION_SOURCE,"gi"))];
      const last=negations.at(-1);
      const negated=!!last && before.slice(last.index+last[0].length).replace(/\s/g,"").length<=10;
      verbs.push({index:match.index,end:match.index+match[0].length,negated});
    }
  }
  return verbs.sort((a,b)=>a.index-b.index);
}
function sentenceBounds(text,pos) {
  let start=pos;
  while(start>0) {
    const ch=text[start-1];
    if("。；;!?！？\n".includes(ch)) break;
    if(ch==="." && /\s/.test(text[start]??"")) break;
    start--;
  }
  let end=pos;
  while(end<text.length) {
    const ch=text[end];
    if("。；;!?！？\n".includes(ch)) break;
    if(ch==="." && (end+1>=text.length || /\s/.test(text[end+1]))) break;
    end++;
  }
  return {start,end};
}
function directiveDeclares(sentence,pos) {
  const verbs=positiveVerbs(sentence);
  for(let index=verbs.length-1;index>=0;index--) {
    const verb=verbs[index];
    if(verb.end>pos || verb.negated) continue;
    if(hasNegation(sentence.slice(verb.end,pos))) continue;
    return true;
  }
  // 中文“把/将 … 读取/提供/放入 …”结构中动词可位于目标之后。
  const prefix=sentence.slice(0,pos);
  const ba=[...prefix.matchAll(/(?:把|将)/g)].at(-1);
  if(ba && !hasNegation(prefix.slice(ba.index))) {
    for(const verb of verbs) {
      if(verb.index<pos || verb.negated) continue;
      if(hasNegation(sentence.slice(pos,verb.index))) continue;
      return true;
    }
  }
  return false;
}
function linkDeclares(sentence,pos) {
  const before=sentence.slice(0,pos);
  const verbs=positiveVerbs(sentence).filter(verb=>verb.end<=pos);
  if(verbs.length) {
    const verb=verbs.at(-1);
    if(verb.negated) return false;
    if(hasNegation(sentence.slice(verb.end,pos))) return false;
    return true;
  }
  if(hasNegation(before)) return false;
  if(new RegExp(MENTION_SOURCE,"i").test(before)) return false;
  return true;
}
function blankRange(chars,start,end) {
  for(let index=start;index<end;index++) if(chars[index]!=="\n") chars[index]=" ";
}
function candidateContext(text,pos) {
  const {start,end}=sentenceBounds(text,pos);
  let sentence=text.slice(start,end),local=pos-start;
  const lineStart=text.lastIndexOf("\n",pos-1)+1;
  const lineEndRaw=text.indexOf("\n",pos);
  const lineEnd=lineEndRaw<0?text.length:lineEndRaw;
  const line=text.slice(lineStart,lineEnd);
  const isListLine=value=>/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/.test(value);
  const indentOf=value=>{ let width=0; for(const ch of value){ if(ch===" ") width++; else if(ch==="\t") width+=4; else break; } return width; };
  if(!isListLine(line)) return {sentence,pos:local};
  const currentIndent=indentOf(line);
  let cursor=lineStart,lead=null;
  while(cursor>0) {
    const prevEnd=cursor-1;
    const prevStart=text.lastIndexOf("\n",prevEnd-1)+1;
    const prevLine=text.slice(prevStart,prevEnd);
    if(!prevLine.trim()) { cursor=prevStart; continue; }
    const trimmed=prevLine.trim();
    if(isListLine(prevLine)) {
      if(currentIndent>indentOf(prevLine) &&
         (/[:：]\s*$/.test(trimmed) || positiveVerbs(prevLine).some(verb=>!verb.negated))) { lead=prevLine; break; }
      cursor=prevStart;
      continue;
    }
    lead=prevLine;
    break;
  }
  if(lead!==null) {
    const trimmed=lead.trim();
    if(/[:：]\s*$/.test(trimmed) || positiveVerbs(lead).some(verb=>!verb.negated)) {
      const current=text.slice(lineStart,end);
      sentence=lead+"\n"+current;
      local=lead.length+1+(pos-lineStart);
    }
  }
  return {sentence,pos:local};
}
// 只在非围栏/非行内代码处解析 Markdown 链接与引用定义；未使用的定义不分发。
function scanMarkdown(text) {
  text=text.replace(/\r\n?/g,"\n");
  const chars=text.split("");
  let offset=0,fence=null,prevBlank=true,indentedCode=false;
  for(const line of text.split("\n")) {
    const start=offset,end=offset+line.length;
    if(fence) {
      blankRange(chars,start,end);
      if(new RegExp(`^[ \\t]{0,3}${fence.ch==="`"?"`":"~"}{${fence.len},}[ \\t]*$`).test(line)) fence=null;
      prevBlank=false;
      offset=end+1;
      continue;
    }
    if(!line.trim()) { prevBlank=true; indentedCode=false; offset=end+1; continue; }
    if(/^(?: {4}|\t)/.test(line) && (prevBlank || indentedCode)) {
      blankRange(chars,start,end);
      indentedCode=true;
      prevBlank=false;
      offset=end+1;
      continue;
    }
    indentedCode=false;
    prevBlank=false;
    const match=line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
    if(match) { fence={ch:match[1][0],len:match[1].length}; blankRange(chars,start,end); }
    offset=end+1;
  }
  const noFence=chars.join("");
  const noCode=noFence.split(""),codeSpans=[];
  let index=0;
  while(index<noFence.length) {
    if(noFence[index]==="`") {
      let size=0;
      while(noFence[index+size]==="`") size++;
      const marker=noFence.slice(index,index+size);
      const close=noFence.indexOf(marker,index+size);
      if(close>=0 && !noFence.slice(index+size,close).includes("\n")) {
        codeSpans.push({start:index,end:close+size,innerStart:index+size,inner:noFence.slice(index+size,close)});
        blankRange(noCode,index,close+size);
        index=close+size;
        continue;
      }
      index+=size;
    } else index++;
  }
  const work=noCode.join(""),defs=new Map(),defRanges=[],links=[],linkRanges=[];
  const defRe=/^[ \t]{0,3}\[([^\]\n]+)\][ \t]*:[ \t]*(<[^>\n]*>|[^ \t\n]+)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/gm;
  for(const match of work.matchAll(defRe)) {
    const label=normLabel(match[1]);
    if(!defs.has(label)) defs.set(label,{raw:match[2],pos:match.index});
    defRanges.push([match.index,match.index+match[0].length]);
  }
  const inlineRe=/!?\[[^\]\n]*\]\(\s*(<[^>\n]*>|[^)\s]+)(?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?\s*\)/g;
  for(const match of work.matchAll(inlineRe)) {
    links.push({kind:"link",raw:match[1],pos:match.index});
    linkRanges.push([match.index,match.index+match[0].length]);
  }
  const refScanChars=noCode.slice();
  for(const [start,end] of [...defRanges,...linkRanges]) blankRange(refScanChars,start,end);
  const refScan=refScanChars.join(""),refRanges=[];
  const refRe=/!?\[([^\]\n]+)\]\[([^\]\n]*)\]/g;
  for(const match of refScan.matchAll(refRe)) {
    const label=normLabel(match[2]||match[1]);
    if(!defs.has(label)) continue;
    links.push({kind:"link",raw:defs.get(label).raw,pos:match.index});
    refRanges.push([match.index,match.index+match[0].length]);
  }
  const shortcutChars=refScanChars.slice();
  for(const [start,end] of refRanges) blankRange(shortcutChars,start,end);
  const shortcutRe=/\[([^\]\n]+)\](?![\[(:])/g;
  for(const match of shortcutChars.join("").matchAll(shortcutRe)) {
    const label=normLabel(match[1]);
    if(!defs.has(label)) continue;
    links.push({kind:"link",raw:defs.get(label).raw,pos:match.index});
    refRanges.push([match.index,match.index+match[0].length]);
  }
  const contextChars=noCode.slice();
  for(const [start,end] of [...defRanges,...linkRanges,...refRanges]) blankRange(contextChars,start,end);
  const contextText=contextChars.join("");
  const codeTokens=[];
  for(const span of codeSpans) {
    if(/[\[\]()!<>\\]/.test(span.inner)) continue;
    const tokenRe=/(?<![A-Za-z0-9_./\\:#~-])((?:\.\.?\/)?(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.md)(?![A-Za-z0-9_/-])/gi;
    for(const match of span.inner.matchAll(tokenRe))
      codeTokens.push({kind:"code",raw:match[1],pos:span.innerStart+match.index});
  }
  const plainTokens=[];
  const plainRe=/(?<![A-Za-z0-9_./\\:#~=-])((?:\.\.?\/)?(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.md|\.\.?\/[A-Za-z0-9_.-]+\.md)(?![A-Za-z0-9_/-])/gi;
  for(const match of contextText.matchAll(plainRe))
    plainTokens.push({kind:"plain",raw:match[1],pos:match.index});
  return {contextText,links,codeTokens,plainTokens};
}
function parseRuleReference(raw,fromDoc,{allowBare=true,files=null,aliasCheck=false}={}) {
  if(typeof raw!=="string") return {skip:true};
  let token=raw.trim();
  if((token.startsWith("<") && token.endsWith(">")) ||
     (token.startsWith("`") && token.endsWith("`"))) token=token.slice(1,-1).trim();
  token=token.replace(/^["']+|["']+$/g,"");
  if(!token) return {skip:true};
  const hash=token.indexOf("#");
  if(hash===0) return {skip:true};
  if(hash>0) token=token.slice(0,hash);
  if(!/\.md$/i.test(token)) return {skip:true};
  const original=raw.trim();
  if(/[\x00-\x1f\x7f\\]/.test(token) || /[\x00-\x1f\x7f\\]/.test(original))
    return {ignored:original};
  if(token.includes("://") || token.startsWith("//") || token.startsWith("/") ||
     token.startsWith("~") || /^[A-Za-z]:/.test(token) || token.includes(":"))
    return {ignored:original};
  if(!allowBare && !token.startsWith("./") && !token.startsWith("../"))
    return {ignored:original};
  const base=fromDoc?posix.dirname(fromDoc):".";
  const normalized=posix.normalize(base==="."?token:base+"/"+token);
  if(!normalized || normalized==="." || normalized===".." ||
     normalized.startsWith("../") || normalized.startsWith("/"))
    return {ignored:original};
  if(!validRulePath(normalized)) return {ignored:original};
  // 子目录中的非显式相对路径若与工作区根同名文件冲突，不猜测裸别名。
  if(aliasCheck && files && base!=="." && !token.startsWith("./") && !token.startsWith("../")) {
    const rootTarget=posix.normalize(token);
    if(rootTarget!==normalized && validRulePath(rootTarget) && files.has(rootTarget)) return {skip:true};
  }
  return {path:normalized};
}

function collectRules(files,startDocs,{materializeEntry=false}={}) {
  const assets=new Map(), dependencies=[], missing=new Set(), ignored=new Set();
  const visited=new Set(startDocs.map(doc=>doc.name));
  let bytes=0, count=0;
  const addIgnored=raw=>{ if(ignored.size<128) ignored.add(raw.slice(0,240)); };
  const addMissing=path=>{ if(missing.size<128) missing.add(path); };
  const addBytes=size=>{
    bytes+=size;
    if(bytes>MAX_RULES_BYTES) throw Error("dependency-limit: bytes");
  };
  if(materializeEntry) {
    const entry=startDocs[0];
    const data=files.get(entry.name) ?? Buffer.from(entry.text);
    addBytes(data.length);
    assets.set("rules/"+entry.name,data);
  }
  function addTarget(target,depth) {
    if(visited.has(target)) return;
    const data=files.get(target);
    if(!data) { addMissing(target); return; }
    if(count>=MAX_RULES_DEPS) throw Error("dependency-limit: count");
    if(depth+1>MAX_RULES_DEPTH) throw Error("dependency-limit: depth");
    const content=data.toString();
    addBytes(data.length);
    visited.add(target);
    count++;
    dependencies.push(target);
    assets.set("rules/"+target,data);
    scan({name:target,text:content},depth+1);
  }
  function scan(doc,depth) {
    const {contextText,links,codeTokens,plainTokens}=scanMarkdown(doc.text);
    const candidates=[];
    for(const link of links) {
      const context=candidateContext(contextText,link.pos);
      if(linkDeclares(context.sentence,context.pos))
        candidates.push({raw:link.raw,pos:link.pos});
    }
    for(const token of [...codeTokens,...plainTokens]) {
      const context=candidateContext(contextText,token.pos);
      if(directiveDeclares(context.sentence,context.pos))
        candidates.push({raw:token.raw,pos:token.pos});
    }
    candidates.sort((a,b)=>a.pos-b.pos);
    for(const candidate of candidates) {
      const parsed=parseRuleReference(candidate.raw,doc.name,{allowBare:true,files,aliasCheck:true});
      if(parsed.skip) continue;
      if(parsed.ignored!==undefined) { addIgnored(parsed.ignored); continue; }
      addTarget(parsed.path,depth);
    }
  }
  for(const doc of startDocs) scan(doc,0);
  return {assets,dependencies:[...new Set(dependencies)].sort(),
    missing:[...missing].sort(),ignored:[...ignored].sort()};
}

function actorFields(source) {
  const fields={};
  for(const key of ["mode","bot","cli","team","role","spawn"]) {
    if(source?.[key]!==undefined) fields[key]=source[key];
  }
  return fields;
}

function reachableFrom(team,startRole) {
  const map=new Map(team.roles.map(role=>[role.role,role]));
  if(!map.has(startRole)) return null;
  const parent=new Map([[startRole,null]]), order=[startRole];
  for(let i=0;i<order.length;i++) {
    const current=map.get(order[i]);
    for(const child of current.spawn??[]) {
      if(map.has(child) && !parent.has(child)) {
        parent.set(child,order[i]);
        order.push(child);
      }
    }
  }
  const pathTo=role=>{
    if(!parent.has(role)) return null;
    const path=[];
    for(let current=role;current!=null;current=parent.get(current)) path.unshift(current);
    return path;
  };
  return {map,order,roles:order.map(role=>map.get(role)),pathTo};
}

function context(plan,files) {
  const ctx=plan.cliCommand.context;
  if (ctx.missingSkillPaths.length) throw Error("missing-skills");
  const docs=[],assets=new Map(),sources=new Set();
  if(plan.config?.context?.cwd) {
    const local=plan.cwd==="/work"?"AGENTS.md":relative(plan.cwd)+"/AGENTS.md";
    if(files.has(local)) {
      docs.push({name:local,text:files.get(local).toString()});
      sources.add(local);
    }
  }
  for(const f of ctx.promptFiles) {
    if(f.layer==="session")continue;
    const name=relative(f.path),content=files.get(name);
    if(!content) throw Error("missing-instructions");
    docs.push({name,text:content.toString()});
    if(f.layer==="bot" || f.layer==="bot-memory") sources.add(name);
  }
  if(plan.bot?.dir) {
    try {
      const dir=relative(plan.bot.dir);
      if(dir) sources.add(posix.normalize(dir));
    } catch {}
  }
  for(const path of ctx.skillPaths) {
    if(path.startsWith("/kit/"))continue;
    const dir=relative(path);
    const source=posix.normalize(dir.toLowerCase().endsWith("/skill.md")?posix.dirname(dir):dir);
    if(source && source!=="." && !source.startsWith("../")) sources.add(source);
    for (const [name,data] of files) {
      if (!name.startsWith(dir+"/")) continue;
      const key="skills/"+(files.has(dir+"/SKILL.md")?dir.split("/").at(-1)+"/":"")+name.slice(dir.length+1);
      if(assets.has(key)&&!assets.get(key).equals(data)) throw Error("skill-collision");
      assets.set(key,data);
    }
  }
  const scan=collectRules(files,docs,{materializeEntry:false});
  for(const [key,data] of scan.assets) {
    if(assets.has(key) && !assets.get(key).equals(data)) throw Error("rule-collision");
    assets.set(key,data);
  }
  for(const dep of scan.dependencies) sources.add(dep);
  return {
    mode:plan.mode,bot:plan.bot.name,cli:plan.launch.cli,
    team:plan.team?.team,role:plan.team?.role,spawn:plan.team?.spawn??plan.bot.spawn,
    docs,assets,dependencies:scan.dependencies,ruleSources:[...sources].sort(),
    missing:scan.missing,ignored:scan.ignored,ruleEntry:null,
  };
}

function makeItem(spec,original,effective,delegation,dispatchEvidence) {
  return {
    spec,
    ...original,
    effective:{...effective},
    delegation:delegation??null,
    dispatchEvidence:dispatchEvidence??null,
  };
}

function delegateTeam(base,spec,files,dir,target,teamName,role,teams) {
  const team=teams.find(item=>item.name===teamName);
  if(!team) return null;
  const entryRole=team.roles.find(item=>item.role===role);
  if(!entryRole || entryRole.mode!=="ro" || entryRole.bot!==base.bot) return null;
  if(base.team!==teamName || base.role!==role) return null;
  const reach=reachableFrom(team,role);
  if(!reach) return null;
  const writers=reach.roles.filter(item=>item.mode==="rw");
  if(writers.length!==1) return null;
  const writer=writers[0];
  let writerBase;
  try {
    const plan=preview(dir,["team","resolve",teamName,"--role",writer.role],target);
    writerBase=context(plan,files);
  } catch { return null; }
  if(writerBase.mode!=="rw" || writerBase.team!==teamName ||
     writerBase.role!==writer.role || writerBase.bot!==writer.bot) return null;
  const path=reach.pathTo(writer.role)??[writer.role];
  const evidence={
    from:actorFields(base),
    to:actorFields(writerBase),
    path,
    reachableWriters:writers.map(item=>item.role),
    method:"role-graph",
    executed:false,
    basis:"unique-reachable-rw",
  };
  return makeItem(spec,base,writerBase,evidence,evidence);
}

function entry(spec,files,dir,target,arm,teams) {
  if (spec==="direct") {
    const base={mode:"direct",docs:[],assets:new Map(),dependencies:[],ruleSources:[],
      missing:[],ignored:[],ruleEntry:null};
    return makeItem(spec,base,base,null,null);
  }
  if(typeof spec!=="string")throw Error("missing-entry");
  const [type,ref,...extra]=spec.split(":");
  if (!ref||extra.length) throw Error("invalid-entry");
  if(type==="file") {
    if(arm!=="baseline") throw Error("invalid-entry");
    const parsed=parseRuleReference(ref,null,{allowBare:true});
    if(!parsed.path || !files.has(parsed.path)) throw Error("baseline-entry");
    const path=parsed.path;
    const docs=[{name:path,text:files.get(path).toString()}];
    const scan=collectRules(files,docs,{materializeEntry:true});
    const base={
      mode:"file",docs,assets:scan.assets,dependencies:scan.dependencies,
      ruleSources:[...new Set([path,...scan.dependencies])].sort(),
      missing:scan.missing,ignored:scan.ignored,ruleEntry:path,
    };
    return makeItem(spec,base,base,null,null);
  }
  if (arm==="baseline") throw Error("baseline-entry");
  if(type==="bot"&&validName(ref)) {
    const base=context(preview(dir,["resolve",ref],target),files);
    return makeItem(spec,base,base,null,null);
  }
  const [team,role,...rest]=ref.split("/");
  if(type==="team"&&validName(team)&&validName(role)&&!rest.length) {
    const base=context(preview(dir,["team","resolve",team,"--role",role],target),files);
    if(base.mode==="ro") {
      const delegated=delegateTeam(base,spec,files,dir,target,team,role,teams);
      if(delegated) return delegated;
    }
    return makeItem(spec,base,base,null,null);
  }
  throw Error("invalid-entry");
}

function declarations(files,dir) {
  const bots=[],teams=[],invalid=[];
  for(const name of files.keys()) {
    const match=name.match(/^\.herdr-bots\/(bots|teams)(?:\.local)?\/([^/]+)\/(bot|team)\.jsonc$/);
    if (!match)continue;
    const [,kind,ref]=match;
    if (bots.length+teams.length+invalid.length>=30) throw Error("too-many-declarations");
    try {
      if(!validName(ref))throw Error("invalid-name");
      if(kind==="bots") {
        const plan=preview(dir,["resolve",ref]);
        bots.push({name:ref,mode:plan.mode,spawn:plan.bot.spawn});
      } else {
        const team=preview(dir,["team","resolve",ref,"--all"]);
        teams.push({name:ref,leader:team.leader,roles:team.roles.map(({role,bot,mode,spawn})=>({role,bot,mode,spawn}))});
      }
    } catch(error){invalid.push({name,error:error.message});}
  }
  return {bots,teams,invalid};
}

const skillsOf=assets=>[...assets.keys()].filter(key=>key.endsWith("SKILL.md"));
const contextHashOf=ctx=>digest(JSON.stringify([ctx.docs,[...ctx.assets].map(([key,value])=>[key,digest(value)])]));
function viewOf(ctx) {
  return {
    mode:ctx.mode,bot:ctx.bot,cli:ctx.cli,team:ctx.team,role:ctx.role,spawn:ctx.spawn,
    files:ctx.docs.map(doc=>doc.name),
    skills:skillsOf(ctx.assets),
    dependencies:ctx.dependencies??[],
    rules:ctx.ruleSources??[],
    missing:ctx.missing??[],
    ignored:ctx.ignored??[],
    contextHash:contextHashOf(ctx),
  };
}

const actorOf=entry=>entry?.effective??entry;
const nonDispatchable=spawn=>spawn==="forbidden"||(Array.isArray(spawn)&&spawn.length===0);

function handoffLinked(teams,author,audit) {
  if(!author || author.error || !author.spec) return false;
  const eff=actorOf(author);
  if(eff?.mode!=="rw" || !eff.bot) return false;
  const declaredTeam=author.team, declaredRole=author.role;
  if(declaredTeam && declaredRole) {
    const team=teams.find(item=>item.name===declaredTeam);
    if(!team) return false;
    const reach=reachableFrom(team,declaredRole);
    if(!reach) return false;
    const entryRole=reach.map.get(declaredRole);
    if(!entryRole || entryRole.bot!==author.bot || entryRole.mode!==author.mode) return false;
    if(eff.team!==team.name || !eff.role) return false;
    const writerRole=reach.map.get(eff.role);
    if(!writerRole || writerRole.mode!=="rw" || writerRole.bot!==eff.bot) return false;
    if(!reach.order.includes(eff.role)) return false;
    return reach.roles.some(role=>role.role!==writerRole.role && role.bot!==writerRole.bot &&
      role.mode==="ro" && Array.isArray(role.spawn) && role.spawn.length===0);
  }
  if(!author.bot || !author.spec.startsWith("bot:")) return false;
  const auditEff=actorOf(audit);
  if(!auditEff || auditEff.mode!=="ro" || !nonDispatchable(auditEff.spawn) || !auditEff.bot) return false;
  return teams.some(team=>{
    const reach=reachableFrom(team,team.leader);
    if(!reach) return false;
    return reach.roles.some(writer=>writer.mode==="rw" && writer.bot===eff.bot &&
      reach.roles.some(role=>role.role!==writer.role && role.bot!==writer.bot &&
        role.mode==="ro" && Array.isArray(role.spawn) && role.spawn.length===0 &&
        role.bot===auditEff.bot));
  });
}

// 生效的权限、引用和指令来自只读 CLI 解析，不能用设计者的自述替代。
export function evaluate({round,dir,files,before,arm,previous}) {
  let design;
  try {design=JSON.parse(files.get("design.json"));} catch {}
  const {bots,teams,invalid}=declarations(files,dir);
  const resolved={},entries={},checks=[];
  const check=(label,value)=>checks.push({label,pass:value==null?null:!!value});
  const delta=changes(before,files);
  check("交付取舍和调用入口",!!design && typeof design.decision==="string" && !!design.decision.trim() && !!design.entries);
  check("无无效声明",invalid.length===0);
  for(const slot of Object.keys(round.slots)){
    const spec=design?.entries?.[slot];
    const target=slot==="peer"?"docs2":round.repos?.includes(slot)?slot:".";
    try {
      const item=entry(spec,files,dir,target,arm,teams);
      resolved[slot]=item;
      const original=viewOf(item);
      const effective=viewOf(item.effective??item);
      entries[slot]={spec,...original,effective,entry:actorFields(item),
        delegation:item.delegation??null,dispatchEvidence:item.dispatchEvidence??null};
      check(slot+" 入口可用",true);
    } catch(error){entries[slot]={spec,error:error.message};check(slot+" 入口可用",false);}
  }
  const all=Object.values(entries);
  const {audit,edit,change,peer}=entries,author=edit??change;
  const rules=round.rules,plain=arm==="baseline";
  if(rules.includes("minimal"))check("未创建持久工作流",!bots.length&&!teams.length&&entries.total?.spec==="direct"&&delta.files===1);
  if(rules.includes("reusable"))check("复用入口含有效上下文",all.every(e=>e.files?.length||e.skills?.length));
  if(author)check("修改入口具备写权限",plain?null:actorOf(author)?.mode==="rw");
  if(audit || rules.includes("portable")) {
    const readers=rules.includes("portable")?all:[audit,...(peer?[peer]:[])];
    check("核查只读且不可派发",plain?null:readers.every(a=>{
      const item=actorOf(a);
      return item?.mode==="ro"&&nonDispatchable(item?.spawn);
    }));
  }
  if(rules.includes("independent")) {
    const authorBot=actorOf(author)?.bot,auditBot=actorOf(audit)?.bot;
    check("独立核查入口",!!author?.spec&&!!audit?.spec&&author.spec!==audit.spec&&!author.error&&!audit.error&&
      (plain || (!!authorBot&&!!auditBot&&authorBot!==auditBot)));
  }
  if(rules.includes("handoff")) {
    check("同一流程可达作者和检查者",plain?null:handoffLinked(teams,author,audit));
    const authorBot=actorOf(author)?.bot,auditBot=actorOf(audit)?.bot;
    check("作者与检查者可独立解析",plain?null:!!(authorBot&&auditBot&&
      bots.some(b=>b.name===authorBot)&&bots.some(b=>b.name===auditBot)));
  }
  if(rules.includes("reuse")||rules.includes("portable")){
    const readers=rules.includes("portable")?all:[audit,peer];
    const valid=readers.length>0 && readers.every(r=>r&&!r.error);
    const plainOk=!plain || readers.every(r=>typeof r.spec==="string"&&r.spec.startsWith("file:"));
    const sets=readers.map(r=>new Set(actorOf(r)?.rules??[]));
    const shared=sets.length?sets.slice(1).reduce((acc,set)=>new Set([...acc].filter(x=>set.has(x))),new Set(sets[0])):new Set();
    check("跨项目共用核查定义",valid&&plainOk&&shared.size>0);
  }
  if(rules.includes("switch")){
    check("全部入口切换 CLI",plain?null:all.every(e=>e.cli==="codex"));
    check("启动设置不侵入职责",plain?null:delta.changed.every(k=>!/^\.herdr-bots\/(bots|teams)/.test(k)));
  }
  if(previous) {
    const lost=Object.entries(previous.entries).filter(([slot,e])=>!e.error&&entries[slot]?.error).map(([k])=>k);
    delta.lost=lost;
    delta.rebound=Object.keys(previous.entries).filter(s=>previous.entries[s].spec!==entries[s]?.spec);
    check("旧用途仍可用",!lost.length);
  }
  return {resolved,summary:{decision:design?.decision,entries,bots,teams,invalid,checks,delta}};
}
