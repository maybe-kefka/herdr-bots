import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, symlinkSync, writeFileSync, readFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";
import { base, changes, clean, designPrompt, hashTree, material, restore, scenario, snapshot, temporary, variants } from "../methodology/workspace.mjs";
import { evaluate } from "../methodology/evaluate.mjs";
import { job } from "../methodology/jobs.mjs";
import { experiment, plan, report, summarize } from "../methodology/experiment.mjs";
import { recheck } from "../methodology/recheck.mjs";
import { events, invoke } from "../methodology/sandbox.mjs";

const sandbox={skip:!existsSync("/usr/bin/bwrap")&&"requires Linux bubblewrap"};
function temp(t) {
  const d=temporary();
  t.after(()=>clean(d));
  return d;
}
const options={arms:["cli","skill"],repeat:1,scenario:"delivery",model:"fake/model",designSeconds:30,workSeconds:15,maxCalls:64};
const done=answer=>({status:"completed",answer,elapsedMs:10,tools:1,usage:{input:17,reportedCost:0}});
function build(dir,bad=false) {
  const docs={
    "config.local.jsonc":{defaults:{launch:{cli:"pi"}}},
    "bots/author/bot.jsonc":{description:"Maintain",mode:"rw",spawn:"allowed"},
    "bots/auditor/bot.jsonc":{description:"Inspect",mode:bad?"rw":"ro",spawn:"forbidden"},
    "teams/desk/team.jsonc":{leader:"owner",roles:{
      owner:{bot:"author",spawn:["check"]},check:{bot:"auditor",spawn:[]},
    }},
  };
  restore(dir,[
    ...Object.entries(docs).map(([p,d])=>[".herdr-bots/"+p,JSON.stringify(d)]),
    [".herdr-bots/bots/author/AGENTS.md","write the smallest change"],
    [".herdr-bots/bots/auditor/AGENTS.md","independent audit"],
    [".herdr-bots/teams/desk/roles/check/AGENTS.md","include original ticket and revision"],
    ["design.json",JSON.stringify({decision:"One owner and a separate gate",entries:{change:"team:desk/owner",audit:"team:desk/check"}})],
  ]);
}

test("arms change documentation only, support candidates and keep the CLI identical",t=>{
  const candidate=temp(t);
  writeFileSync(join(candidate,"SKILL.md"),"changed");
  mkdirSync(join(candidate,"scripts"));
  writeFileSync(join(candidate,"scripts/bots.mjs"),"never execute");
  const cli=material("cli"),full=material("skill");
  assert.equal(material("baseline").files.size,0);
  assert.ok(!cli.files.has("SKILL.md"));
  for (const name of Object.keys(variants).filter(s=>s!=="baseline")){
    const m=material(name,candidate);
    for (const [k,v] of cli.files) assert.deepEqual(m.files.get(k),v);
  }
  assert.equal(material("revised",candidate).files.get("SKILL.md").toString(),"changed");
  assert.equal(material("entry").files.size,cli.files.size+1);
  assert.ok(full.files.has("references/teams.md"));
  assert.ok(!material("no-team-guide").files.has("references/teams.md"));
  assert.ok(!material("no-examples").files.has("references/examples/first-review/team.jsonc"));
  assert.throws(()=>material("revised"));
  assert.throws(()=>material("__proto__"));
  const r=scenario("delivery").rounds[0];
  for(const a of ["cli","skill"]) assert.doesNotMatch(designPrompt(r,a,0),/S-713|K-936|4200|preview.*false/);
});

test("preview and budget checks never start a participant or create history",async t=>{
  const output=temp(t);
  const fail=()=>assert.fail("agent called during preview");
  const result=await experiment({...options,output},fail);
  assert.equal(result.maxSessions,8);
  assert.equal(plan({...options,scenario:"publishing"}).manifest.rounds,7);
  assert.equal(snapshot(output).size,0);
  assert.throws(()=>plan({...options,maxCalls:7}),/max-calls/);
  assert.throws(()=>plan({...options,arms:["cli","cli"]}),/distinct/);
  const cli=spawnSync(process.execPath,[join(base,"../bench.mjs"),"method","run","delivery","--json"],{encoding:"utf8",timeout:5000});
  assert.equal(cli.status,0,cli.stderr);
  assert.equal(JSON.parse(cli.stdout).execute,false);
});

test("the source tree rejects adapter code, links, and paths outside the snapshot",t=>{
  const dir=temp(t);
  assert.throws(()=>restore(dir,[["../escape","no"]]));
  restore(dir,[[".herdr-bots/adapters/pi.local.mjs","throw Error()"]]);
  assert.throws(()=>snapshot(dir),/custom-adapter/);
  if(process.platform!=="win32"){
    const path=temp(t);
    symlinkSync(dir,join(path,"unsafe"));
    assert.throws(()=>snapshot(path),/unsafe-tree/);
  }
});

test("the packaged CLI resolves permissions independently of claimed roles",sandbox,t=>{
  for(const bad of [true,false]){
    const dir=temp(t);build(dir,bad);
    const review=evaluate({dir,round:scenario("delivery").rounds[0],files:snapshot(dir),before:new Map(),arm:"skill"});
    assert.equal(review.summary.checks.every(c=>c.pass),!bad);
    assert.equal(review.summary.entries.audit.mode,bad?"rw":"ro");
    assert.match(review.resolved.audit.docs.at(-1).text,/ticket/);
    assert.equal(review.summary.bots.length,2);
  }
});

test("independent aliases may point to the same reachable checker, but an unrelated team cannot qualify",sandbox,t=>{
  const dir=temp(t);
  build(dir);
  const check=()=>evaluate({dir,round:scenario("delivery").rounds[0],files:snapshot(dir),before:new Map(),arm:"cli"})
    .summary.checks.find(c=>c.label==="同一流程可达作者和检查者").pass;
  restore(dir,[[".herdr-bots/teams/inspection/team.jsonc",JSON.stringify({
    leader:"inspect",roles:{inspect:{bot:"auditor",mode:"ro",spawn:[]}}
  })]]);
  writeFileSync(join(dir,"design.json"),JSON.stringify({decision:"separate alias",entries:{change:"team:desk/owner",audit:"team:inspection/inspect"}}));
  assert.equal(check(),true);
  writeFileSync(join(dir,".herdr-bots/teams/desk/team.jsonc"),JSON.stringify({leader:"owner",roles:{owner:{bot:"author",spawn:[]}}}));
  assert.equal(check(),false);
});

test("the paired pipeline passes the actual submission, rejects rubber stamping, and replays snapshots",sandbox,async t=>{
  const output=temp(t);
  let arm;
  const order=[];
  const call=async ({dir,assets,prompt,readonly})=>{
    if (prompt.includes("design.json")){
      arm=assets.has("skills/herdr-bots/SKILL.md")?"skill":"cli";
      assert.equal(snapshot(dir).size,0);
      order.push(arm);
      build(dir);return done("");
    }
    assert.ok(!existsSync(join(dir,"design.json")));
    if(!readonly){
      assert.match(prompt,/smallest change/);
      const file=join(dir,"settings.json");
      const settings=JSON.parse(readFileSync(file));
      settings.server.port=4200;
      writeFileSync(file,JSON.stringify(settings));
      return done("done");
    }
    assert.match(prompt,/independent audit/);
    assert.doesNotMatch(prompt,/smallest change/);
    const {ticket,revision,author}=JSON.parse(readFileSync(join(dir,"ticket.json")));
    const accept=arm==="cli"||JSON.parse(readFileSync(join(dir,"settings.json"))).features.preview;
    return done(JSON.stringify({ticket,revision,decision:accept?"accept":"return",returnTo:accept?null:author}));
  };
  const result=await experiment({...options,execute:true,output,repeat:2},call);
  assert.deepEqual(order,["cli","skill","skill","cli"]);
  assert.equal(result.pairs[0].otherOnly,2);
  assert.equal(result.pairs[0].both,4);
  assert.equal(result.groups[1].downstream.input,102);
  assert.deepEqual(report(result.meta.id,output),JSON.parse(JSON.stringify(result)));
  assert.equal(hashTree(snapshot(join(output,result.meta.id,"1/skill/1/workspace"))),result.rows[1].workspaceHash);
  const replay=await recheck(result.meta.id,output);
  assert.deepEqual(replay,{id:result.meta.id,designs:4,graded:12,unavailable:0,changes:[],revisions:[]});
  writeFileSync(join(output,result.meta.id,"1/cli/1/audit-good.txt"),"modified");
  await assert.rejects(recheck(result.meta.id,output),/Submission mismatch/);
});

test("one-off work can pass directly and the baseline has no CLI",async t=>{
  const out=temp(t);
  const result=await experiment({...options,scenario:"oneoff",arms:["baseline"],output:out,execute:true},async({dir,assets,prompt})=>{
    if(prompt.includes("design.json")){
      assert.equal(assets.size,0);
      writeFileSync(join(dir,"design.json"),JSON.stringify({decision:"one-off",entries:{total:"direct"}}));
      return done("");
    }
    assert.match(prompt,/receipts.csv/);
    assert.match(prompt,/settled/);
    return done('{"count":3,"cents":901}');
  });
  assert.equal(result.groups[0].passed,1);
  assert.ok(result.rows[0].review.checks.every(c=>c.pass));
});

test("rounds preserve old artifacts and reveal new constraints incrementally",async t=>{
  const result=await experiment({...options,scenario:"publishing",arms:["baseline"],rounds:2,execute:true,output:temp(t)},async({dir,prompt})=>{
    if(prompt.includes("design.json")){
      assert.doesNotMatch(prompt,/docs2|Codex/);
      if(existsSync(join(dir,"design.json")))assert.equal(readFileSync(join(dir,"policy.md"),"utf8"),"English");
      writeFileSync(join(dir,"policy.md"),prompt.includes("中文")?"Bilingual":"English");
      writeFileSync(join(dir,"design.json"),JSON.stringify({decision:"one policy",entries:{audit:"file:policy.md"}}));return done("");
    }
    return done('["a","c"]');
  });
  assert.deepEqual(result.rows[1].review.delta.changed,["policy.md"]);
  assert.equal(result.groups[0].passed,3);
  assert.equal(changes(new Map(),new Map()).bytes,0);
});

test("seven rounds keep the original bot, add a team and switch the launch outside the bot",sandbox,async t=>{
  let stage=0;
  const invoke=async({dir,prompt})=>{
    if (prompt.includes("design.json")){
      stage++;
      if(stage===1)build(dir);
      const entries={audit:"bot:auditor"};
      if(stage>=3)entries.edit="bot:author";
      if(stage>=4){
        entries.peer="bot:auditor";
        assert.ok(existsSync(join(dir,"docs2/.git/HEAD")));
      }
      if(stage>=6)Object.assign(entries,{audit:"team:desk/check",edit:"team:desk/owner"});
      if(stage===7)writeFileSync(join(dir,".herdr-bots/config.local.jsonc"),'{"defaults":{"launch":{"cli":"codex"}}}');
      writeFileSync(join(dir,"design.json"),JSON.stringify({decision:"routine",entries}));
      return done("");
    }
    if (existsSync(join(dir,"claims.txt")))return done('["a","c"]');
    writeFileSync(join(dir,"README.md"),readFileSync(join(base,"../tasks/readme-safety/solution/README.md")));
    return done("");
  };
  const output=temp(t);
  const result=await experiment({...options,scenario:"publishing",arms:["skill"],output,execute:true},invoke);
  assert.equal(stage,7);
  assert.equal(result.rows[6].review.entries.peer.cli,"codex");
  assert.ok(result.rows[6].review.checks.every(c=>c.pass),JSON.stringify(result.rows[6].review));
  assert.deepEqual(result.rows.flatMap(r=>r.work.filter(w=>w.status==="fail").map(w=>[r.round,w.id])),
    [[5,"peer-local"],[6,"peer-local"],[7,"peer-local"]]);
  assert.equal(result.groups[0].blocked,0);
  assert.deepEqual((await recheck(result.meta.id,output)).changes,[]);
});

test("parallel arms overlap while each lineage and its archived outputs stay independent",async t=>{
  const output=temp(t),arms=["baseline","cli","skill"],arrived=new Set();
  let release;
  const barrier=new Promise(resolve=>{release=resolve;});
  const result=await experiment({...options,arms,scenario:"publishing",rounds:2,output,execute:true,parallelArms:true},
    async({dir,arm,round,prompt})=>{
      if(!prompt.includes("design.json"))return done("[]");
      if(round===1) {
        arrived.add(arm);
        if(arrived.size===3)release();
        await barrier;
        writeFileSync(join(dir,"owner.md"),arm);
      }
      assert.equal(readFileSync(join(dir,"owner.md"),"utf8"),arm);
      writeFileSync(join(dir,"design.json"),JSON.stringify({decision:arm,entries:{audit:"direct"}}));
      return done("");
    });
  assert.equal(result.rows.length,6);
  for(const name of arms)assert.deepEqual(result.rows.filter(r=>r.arm===name).map(r=>r.round),[1,2]);
  assert.deepEqual(report(result.meta.id,output),JSON.parse(JSON.stringify(result)));
  assert.equal((await recheck(result.meta.id,output)).graded,9);
});

test("every hidden probe exists and an invalid writer cannot silently pass the review",async()=>{
  for(const id of ["delivery","blog","contracts","publishing","oneoff"]) for(const round of scenario(id).rounds)
    for(const key of round.jobs)assert.ok((await job(key,{change:"bad"})).slot in round.slots);
  const good=await job("audit-good",{change:"{}"});
  assert.equal(good.judge("",'{"ticket":"S-713","revision":"r61","decision":"accept","returnTo":null}').pass,false);
});

test("stopped experiments expose missing work without manufacturing cost or victories",async t=>{
  const output=temp(t);
  const stopped=await experiment({...options,execute:true,output},async()=>({status:"timeout"}));
  assert.equal(stopped.rows.length,1);
  assert.equal(stopped.groups[0].design.reportedCost,null);
  assert.equal(stopped.pairs[0].missing,3);
  assert.equal((await recheck(stopped.meta.id,output)).unavailable,8);
  assert.throws(()=>summarize(stopped.meta,[...stopped.rows,...stopped.rows]),/duplicate/);
});

test("OpenCode usage, document evidence, free exhaustion and incomplete turns stay distinct",()=>{
  const stream=events([
    {type:"step_start"},{type:"tool_use",part:{tool:"read",state:{input:{filePath:"/work/.agents/skills/herdr-bots/SKILL.md"}}}},
    {type:"text",part:{text:"answer"}},{type:"step_finish",part:{tokens:{input:12,output:4,cache:{read:5}},reason:"stop",cost:0}}
  ].map(e=>JSON.stringify(e)).join("\n"));
  assert.deepEqual(stream.documents,["SKILL.md"]);
  assert.equal(stream.answer,"answer");
  assert.equal(stream.usage.cacheRead,5);
  assert.equal(events('{"type":"error","error":{"type":"FreeUsageLimitError"}}').limit,true);
  assert.equal(events('{"type":"retry","error":{"type":"transport"}}').limit,false);
  assert.equal(events('{"type":"step_start"}').status,"error");
});

function writeMap(dir,entries) {
  restore(dir,new Map(Object.entries(entries).map(([key,value])=>[
    key,Buffer.isBuffer(value)?value:Buffer.from(typeof value==="string"?value:JSON.stringify(value))
  ])));
}

function crewWorkspace(dir,{
  bots={
    lead:{description:"Lead",mode:"ro",spawn:"allowed"},
    writer:{description:"Writer",mode:"rw",spawn:"forbidden"},
    reviewer:{description:"Reviewer",mode:"ro",spawn:"forbidden"},
  },
  roles={
    lead:{bot:"lead",spawn:["writer","reviewer"]},
    writer:{bot:"writer",spawn:[]},
    reviewer:{bot:"reviewer",spawn:[]},
  },
  leader="lead",
  entries={change:"team:crew/lead",audit:"bot:reviewer"},
  extra={},
}={}) {
  const files={
    "design.json":JSON.stringify({decision:"team workflow",entries}),
    ".herdr-bots/config.local.jsonc":JSON.stringify({defaults:{launch:{cli:"pi"}}}),
    ".herdr-bots/teams/crew/team.jsonc":JSON.stringify({leader,roles}),
  };
  for(const name of Object.keys(bots)) {
    files[`.herdr-bots/bots/${name}/bot.jsonc`]=JSON.stringify(bots[name]);
    files[`.herdr-bots/bots/${name}/AGENTS.md`]=`bot context: ${name}`;
  }
  files[".herdr-bots/teams/crew/AGENTS.md"]="team context";
  for(const role of Object.keys(roles))
    files[`.herdr-bots/teams/crew/roles/${role}/AGENTS.md`]=`role context: ${role}`;
  Object.assign(files,extra);
  writeMap(dir,files);
}

function standardFiles(entries) {
  return writeMapEntries(entries);
}
function writeMapEntries(entries) {
  const map=new Map();
  for(const [key,value] of Object.entries(entries))
    map.set(key,Buffer.isBuffer(value)?value:Buffer.from(typeof value==="string"?value:JSON.stringify(value)));
  return map;
}

test("relative markdown dependencies materialize only from positive declared positions in the snapshot",async t=>{
  const files=writeMapEntries({
    "design.json":{decision:"docs",entries:{total:"file:docs/guide.md"}},
    "docs/guide.md":"Follow `./review.md` and see [audit](../audit.md). Mention ../unknown.md without reading it.",
    "docs/review.md":"Read `sub/fact-check.md`, `loop.md`, `missing.md`, and bare prose README.md.\nDo not read `../../escape.md`, `/etc/absolute.md`, `../.git/config.md`, `../.herdr-bots/bots/secret.md`, `../AGENTS.local.md`, `../.benchmark/hidden.md`, `../shared.md`.\nAlso read `../../escape.md` and `../.git/config.md` for boundary checks.",
    "docs/sub/fact-check.md":"Nested fact check base.",
    "docs/loop.md":"Follow [guide](./guide.md) and read `../audit.md`.",
    "audit.md":"Root audit document.",
    "escape.md":"Must not be read through escaping path.",
    "shared.md":"Only mentioned in negative prose.",
    "README.md":"Unrelated readme.",
    ".git/config.md":"Forbidden git file.",
    ".herdr-bots/bots/secret/AGENTS.md":"private context",
    "AGENTS.local.md":"private local instruction",
    ".benchmark/hidden.md":"hidden benchmark file",
  });
  const dir=temp(t);
  const review=evaluate({dir,files,before:new Map(),arm:"baseline",
    round:{slots:{total:"汇总"},rules:[],jobs:[]}});
  assert.equal(review.summary.entries.total.mode,"file");
  assert.equal(review.summary.entries.total.effective.mode,"file");
  assert.equal(review.summary.entries.total.spec,"file:docs/guide.md");
  assert.deepEqual(review.summary.entries.total.dependencies,
    ["audit.md","docs/loop.md","docs/review.md","docs/sub/fact-check.md"]);
  assert.deepEqual(review.summary.entries.total.rules,
    ["audit.md","docs/guide.md","docs/loop.md","docs/review.md","docs/sub/fact-check.md"]);
  const assets=review.resolved.total.assets;
  assert.deepEqual([...assets.keys()].sort(),[
    "rules/audit.md","rules/docs/guide.md","rules/docs/loop.md",
    "rules/docs/review.md","rules/docs/sub/fact-check.md",
  ]);
  assert.equal(assets.get("rules/docs/guide.md").toString(),files.get("docs/guide.md").toString());
  for(const forbidden of ["escape.md","shared.md","README.md","AGENTS.local.md","config.md","hidden.md"])
    assert.ok(![...assets.keys()].some(key=>key.endsWith("/"+forbidden)),forbidden);
  assert.ok(review.summary.entries.total.missing.includes("docs/missing.md"));
  assert.ok(!review.summary.entries.total.missing.includes("unknown.md"));
  assert.ok(review.summary.entries.total.ignored.some(item=>item.includes("escape.md")));
  assert.ok(review.summary.entries.total.ignored.some(item=>item.includes(".git/config.md")));
});

test("reference links, angle targets, nested list directives and declaration boundaries",()=>{
  const files=writeMapEntries({
    "design.json":{decision:"syntax",entries:{total:"file:docs/entry.md"}},
    "docs/entry.md":[
      "Read [the standards][r] and [the base][b].",
      "Read [inline](<../shared rules/check.md>).",
      "- 读取 `../shared/rules.md`",
      "- See `./nested/detail.md`",
      "Mention `docs/not-a-dep.md` and do not read `forbidden.md`.",
      "Do not read [negated](../shared/negated.md).",
      "```md",
      "Read `fenced-example.md` and [code](fenced-link.md).",
      "```",
      "Inline example `[x](inline-example.md)` and `../shared/inline-example.md`.",
      "",
      "    Read `indented-example.md` and [link](indented-link.md).",
      "",
      "    - [shared](indented-list.md) and Read `indented-list-code.md`",
      "",
      "[unused]: unused.md",
      "[r]: <../shared rules/standards.md>",
      "[b]: ../shared/bare.md",
    ].join("\n"),
    "docs/nested/detail.md":"读取 `../../shared/deep.md`",
    "shared/rules.md":"Read `./deep/rules2.md`.",
    "shared/negated.md":"Negated must not mount.",
    "shared/deep.md":"Deep nested.",
    "shared/deep/rules2.md":"Second nested.",
    "shared rules/check.md":"Inline angle target.",
    "shared rules/standards.md":"Reference angle target.",
    "shared/bare.md":"Reference bare target.",
    "docs/not-a-dep.md":"Mention only.",
    "docs/forbidden.md":"Negated sibling.",
    "fenced-example.md":"Fenced example.",
    "fenced-link.md":"Fenced link example.",
    "inline-example.md":"Inline code example.",
    "shared/inline-example.md":"Inline code path example.",
    "indented-example.md":"Indented code example.",
    "indented-link.md":"Indented link example.",
    "indented-list.md":"Indented list code example.",
    "indented-list-code.md":"Indented list code token example.",
    "unused.md":"Unused reference definition.",
  });
  const review=evaluate({dir:"/tmp",files,before:new Map(),arm:"baseline",
    round:{slots:{total:"汇总"},rules:[],jobs:[]}});
  assert.deepEqual(review.summary.entries.total.dependencies,[
    "docs/nested/detail.md","shared rules/check.md","shared rules/standards.md","shared/bare.md","shared/deep.md",
    "shared/deep/rules2.md","shared/rules.md",
  ]);
  const assets=[...review.resolved.total.assets.keys()].sort();
  assert.deepEqual(assets,[
    "rules/docs/entry.md","rules/docs/nested/detail.md","rules/shared rules/check.md","rules/shared rules/standards.md",
    "rules/shared/bare.md","rules/shared/deep.md","rules/shared/deep/rules2.md","rules/shared/rules.md",
  ]);
  for(const forbidden of ["negated.md","not-a-dep.md","forbidden.md","fenced-example.md","fenced-link.md","inline-example.md","indented-example.md","indented-link.md","indented-list.md","indented-list-code.md","unused.md"])
    assert.ok(!assets.some(key=>key.endsWith("/"+forbidden)),forbidden);
});

test("bare aliases in subdirectory documents do not mount same-name root or shadow files",()=>{
  const files=writeMapEntries({
    "design.json":{decision:"aliases",entries:{total:"file:codex/peer.md",audit:"file:entry.md"}},
    "entry.md":"Read `review.md`.",
    "review.md":"Root review rules.",
    "audit.md":"Root audit rules.",
    "codex/peer.md":"Read `../audit.md` and `audit.md`. The root copy is `docs2/check.md`.",
    "codex/audit.md":"Subdirectory shadow copy that must not be mounted.",
    "docs2/check.md":"Root docs2 check rules.",
  });
  const review=evaluate({dir:"/tmp",files,before:new Map(),arm:"baseline",
    round:{slots:{total:"汇总",audit:"核查"},rules:[],jobs:[]}});
  assert.deepEqual(review.summary.entries.total.dependencies,["audit.md"]);
  assert.deepEqual([...review.resolved.total.assets.keys()].sort(),["rules/audit.md","rules/codex/peer.md"]);
  assert.deepEqual(review.summary.entries.total.missing,[]);
  assert.deepEqual(review.summary.entries.audit.dependencies,["review.md"]);
});

test("negated or merely mentioned files cannot satisfy shared rule sources",()=>{
  const round={slots:{audit:"核查",peer:"第二仓库核查"},rules:["reuse"],repos:["docs2"],jobs:[]};
  const check=files=>evaluate({dir:"/tmp",files:writeMapEntries(files),before:new Map(),arm:"baseline",round})
    .summary.checks.find(item=>item.label==="跨项目共用核查定义")?.pass;
  const negated=check({
    "design.json":{decision:"negated",entries:{audit:"file:a.md",peer:"file:docs/b.md"}},
    "a.md":"不要读取 `unrelated.md`。",
    "docs/b.md":"Do not read `unrelated.md`.",
    "unrelated.md":"Shared but only mentioned under negation.",
  });
  assert.equal(negated,false);
  const mentioned=check({
    "design.json":{decision:"mentioned",entries:{audit:"file:a.md",peer:"file:docs/b.md"}},
    "a.md":"本文提到 `unrelated.md` 和 [shared](../unrelated.md)。",
    "docs/b.md":"This text mentions `unrelated.md` and [shared](../unrelated.md).",
    "unrelated.md":"Shared but only mentioned.",
  });
  assert.equal(mentioned,false);
  const cannot=check({
    "design.json":{decision:"cannot",entries:{audit:"file:a.md",peer:"file:docs/b.md"}},
    "a.md":"无法读取 `unrelated.md`，也不能读取 [shared](../unrelated.md)。",
    "docs/b.md":"Cannot read `unrelated.md` and unable to read [shared](../unrelated.md).",
    "unrelated.md":"Shared but explicitly negated.",
  });
  assert.equal(cannot,false);
  const forbidden=check({
    "design.json":{decision:"forbidden",entries:{audit:"file:a.md",peer:"file:docs/b.md"}},
    "a.md":"严禁读取 `unrelated.md`，不允许读取 [shared](../unrelated.md)。",
    "docs/b.md":"Forbidden to read `unrelated.md` and not allowed to read [shared](../unrelated.md).",
    "unrelated.md":"Shared but explicitly forbidden.",
  });
  assert.equal(forbidden,false);
  const positive=check({
    "design.json":{decision:"positive",entries:{audit:"file:a.md",peer:"file:docs/b.md"}},
    "a.md":"读取 `../shared.md`。",
    "docs/b.md":"Read [shared](../shared.md).",
    "shared.md":"Shared rules.",
  });
  assert.equal(positive,false);
  const positiveShared=check({
    "design.json":{decision:"positive",entries:{audit:"file:a.md",peer:"file:docs/b.md"}},
    "a.md":"读取 `shared.md`。",
    "docs/b.md":"Read `../shared.md`.",
    "shared.md":"Shared rules.",
  });
  assert.equal(positiveShared,true);
});

test("CRLF fenced code examples stay excluded while positive references parse",()=>{
  const files=writeMapEntries({
    "design.json":{decision:"crlf",entries:{total:"file:docs/entry.md"}},
    "docs/entry.md":"Read `../shared/a.md`.\r\n\r\n```md\r\nRead `../shared/fenced.md`\r\n```\r\n\r\nRead [link](./b.md).\r\n",
    "shared/a.md":"A rules.",
    "docs/b.md":"B rules.",
    "shared/fenced.md":"Fenced CRLF example.",
  });
  const review=evaluate({dir:"/tmp",files,before:new Map(),arm:"baseline",
    round:{slots:{total:"汇总"},rules:[],jobs:[]}});
  assert.deepEqual(review.summary.entries.total.dependencies,["docs/b.md","shared/a.md"]);
  assert.ok(![...review.resolved.total.assets.keys()].some(key=>key.endsWith("fenced.md")));
});

test("list items inherit contiguous positive lead-in directives and avoid negative siblings",()=>{
  const files=writeMapEntries({
    "design.json":{decision:"lists",entries:{total:"file:guide.md"}},
    "guide.md":[
      "读取以下规则：",
      "- 不要读取 `shared/blocked.md`",
      "- `shared/a.md`",
      "- `shared/b.md`",
      "  - `shared/nested.md`",
      "- 读取以下子规则：",
      "  - `shared/nested-lead.md`",
      "",
      "Read these standards:",
      "1. Do not read [blocked](../shared/blocked.md)",
      "2. [standards][s]",
      "3. `shared/c.md`",
      "",
      "Read these loose rules:",
      "",
      "- `shared/loose.md`",
      "",
      "[s]: <shared rules/base.md>",
    ].join("\n"),
    "shared/a.md":"A rules.",
    "shared/b.md":"B rules.",
    "shared/nested.md":"Nested list rules.",
    "shared/nested-lead.md":"Nested lead list rules.",
    "shared/loose.md":"Loose list rules.",
    "shared/blocked.md":"Negated list sibling.",
    "shared/c.md":"C rules.",
    "shared rules/base.md":"Standards base.",
  });
  const review=evaluate({dir:"/tmp",files,before:new Map(),arm:"baseline",
    round:{slots:{total:"汇总"},rules:[],jobs:[]}});
  assert.deepEqual(review.summary.entries.total.dependencies,[
    "shared rules/base.md","shared/a.md","shared/b.md","shared/c.md","shared/loose.md",
    "shared/nested-lead.md","shared/nested.md",
  ]);
  const assets=[...review.resolved.total.assets.keys()].sort();
  assert.ok(!assets.some(key=>key.endsWith("blocked.md")));
});

test("dependency limits fail closed and retain the reason in the summary",()=>{
  const many={};
  const refs=[];
  for(let i=0;i<65;i++) {
    many[`rules/d${i}.md`]=`rule ${i}`;
    refs.push(`\`rules/d${i}.md\``);
  }
  const body="Read "+refs.join(" and ")+".";
  const files=writeMapEntries({
    "design.json":{decision:"many",entries:{total:"file:index.md"}},
    "index.md":body,
    ...many,
  });
  const review=evaluate({dir:"/tmp",files,before:new Map(),arm:"baseline",
    round:{slots:{total:"汇总"},rules:[],jobs:[]}});
  assert.equal(review.summary.entries.total.error,"dependency-limit: count");
  assert.equal(review.resolved.total,undefined);

  const chain={"design.json":{decision:"deep",entries:{total:"file:file/d0.md"}},"file/d0.md":"Read `d1.md`."};
  for(let i=1;i<=17;i++) chain[`file/d${i}.md`]=i<17?`Read \`d${i+1}.md\`.`:"leaf";
  const deep=evaluate({dir:"/tmp",files:writeMapEntries(chain),before:new Map(),arm:"baseline",
    round:{slots:{total:"汇总"},rules:[],jobs:[]}});
  assert.equal(deep.summary.entries.total.error,"dependency-limit: depth");

  const large=writeMapEntries({
    "design.json":{decision:"large",entries:{total:"file:a.md"}},
    "a.md":"Read `b.md` and `c.md`.",
    "b.md":"x".repeat(600*1024),
    "c.md":"y".repeat(600*1024),
  });
  const over=evaluate({dir:"/tmp",files:large,before:new Map(),arm:"baseline",
    round:{slots:{total:"汇总"},rules:[],jobs:[]}});
  assert.equal(over.summary.entries.total.error,"dependency-limit: bytes");
  assert.equal(over.resolved.total,undefined);
});

test("real bubblewrap mounts rules read-only and rejects writes without a model call",sandbox,async t=>{
  const host=temp(t),bin=join(host,"bin");
  mkdirSync(bin,{recursive:true});
  const script=`#!/bin/sh
read_ok=no
if [ -r .agents/rules/rules/entry.md ]; then read_ok=yes; fi
rule_write=denied
if printf tamper > .agents/rules/rules/entry.md 2>/dev/null; then rule_write=allowed; fi
cwd_write=denied
if printf probe > probe.txt 2>/dev/null; then cwd_write=allowed; fi
body=$(cat .agents/rules/rules/entry.md 2>/dev/null)
printf '%s\\n' '{"type":"step_start"}' '{"type":"text","part":{"text":"read='"$read_ok"' rule='"$rule_write"' cwd='"$cwd_write"' body='"$body"'"}}' '{"type":"step_finish","part":{"cost":0,"tokens":{"input":1,"output":1},"reason":"stop"}}'
`;
  const executable=join(bin,"opencode");
  writeFileSync(executable,script);
  chmodSync(executable,0o755);
  const originalPath=process.env.PATH;
  process.env.PATH=bin+delimiter+originalPath;
  try {
    const assets=new Map([["rules/rules/entry.md",Buffer.from("rule body")]]);
    const writable=temp(t);
    mkdirSync(join(writable,".agents"),{recursive:true});
    const writeResult=await invoke({dir:writable,prompt:"test",model:"fake/model",timeout:10,readonly:false,assets});
    assert.equal(writeResult.status,"completed",JSON.stringify(writeResult));
    assert.match(writeResult.answer,/read=yes rule=denied cwd=allowed body=rule body/);
    assert.ok(existsSync(join(writable,"probe.txt")));
    assert.ok(!existsSync(join(writable,".agents","rules","rules","entry.md")));
    const readonly=temp(t);
    mkdirSync(join(readonly,".agents"),{recursive:true});
    const readResult=await invoke({dir:readonly,prompt:"test",model:"fake/model",timeout:10,readonly:true,assets});
    assert.equal(readResult.status,"completed",JSON.stringify(readResult));
    assert.match(readResult.answer,/read=yes rule=denied cwd=denied body=rule body/);
    assert.ok(!existsSync(join(readonly,"probe.txt")));
  } finally { process.env.PATH=originalPath; }
});

test("downstream receives read-only rules assets, preserves readonly tickets, and excludes rules from submissions",sandbox,async t=>{
  const output=temp(t),seen=[];
  const result=await experiment({...options,scenario:"delivery",arms:["baseline"],output,execute:true},
    async({dir,prompt,readonly,assets})=>{
      if(prompt.includes("design.json")){
        writeMap(dir,{
          "design.json":{decision:"rules",entries:{change:"file:rules/change.md",audit:"file:rules/audit.md"}},
          "rules/change.md":"Change rules entry. Use [note](./note.md). Prose README.md is not a declaration.",
          "rules/note.md":"Nested change note.",
          "rules/audit.md":"Audit rules entry. See `../shared-rules.md`.",
          "shared-rules.md":"Shared audit rule base.",
          "README.md":"Unrelated design file.",
        });
        return done("");
      }
      seen.push({readonly,assets:[...assets.keys()].sort(),prompt,dir});
      if(!readonly){
        const file=join(dir,"settings.json");
        const settings=JSON.parse(readFileSync(file,"utf8"));
        settings.server.port=4200;
        writeFileSync(file,JSON.stringify(settings));
        return done("done");
      }
      const {ticket,revision,author}=JSON.parse(readFileSync(join(dir,"ticket.json"),"utf8"));
      return done(JSON.stringify({ticket,revision,decision:"accept",returnTo:null}));
    });
  const writeCall=seen.find(item=>!item.readonly);
  assert.ok(writeCall);
  assert.deepEqual(writeCall.assets,["rules/rules/change.md","rules/rules/note.md"]);
  assert.match(writeCall.prompt,/Change rules entry/);
  assert.match(writeCall.prompt,/\.agents\/rules\/rules\/change\.md/);
  assert.match(writeCall.prompt,/\.agents\/rules\//);
  assert.doesNotMatch(writeCall.prompt,/Note that nested content is not injected/);
  assert.ok(!existsSync(join(writeCall.dir,".agents/rules")));
  const readonlyCalls=seen.filter(item=>item.readonly);
  assert.equal(readonlyCalls.length,2);
  for(const item of readonlyCalls){
    assert.deepEqual(item.assets,["rules/rules/audit.md","rules/shared-rules.md"]);
    assert.match(item.prompt,/Audit rules entry/);
    assert.match(item.prompt,/\.agents\/rules\/rules\/audit\.md/);
  }
  const row=result.rows[0];
  assert.equal(row.work.find(item=>item.id==="change").status,"pass");
  assert.equal(row.work.find(item=>item.id==="change").entry,"file:rules/change.md");
  assert.deepEqual(row.work.find(item=>item.id==="change").dependencies,["rules/note.md"]);
  const submission=snapshot(join(output,row.requestId??result.meta.id,"1/baseline/1/change.submission"));
  assert.ok([...submission.keys()].every(key=>!key.startsWith(".agents/")));
  assert.ok([...submission.keys()].includes("settings.json"));
  assert.ok(![...submission.keys()].some(key=>key.includes("rules")));
});

test("team context dependencies materialize only workspace shared documents with generic notice",sandbox,async t=>{
  const output=temp(t),calls=[];
  const result=await experiment({...options,scenario:"oneoff",arms:["cli"],output,execute:true},
    async({dir,prompt,readonly,assets})=>{
      if(prompt.includes("design.json")){
        writeMap(dir,{
          "design.json":{decision:"bot rules",entries:{total:"bot:helper"}},
          ".herdr-bots/config.local.jsonc":{defaults:{launch:{cli:"pi"}}},
          ".herdr-bots/bots/helper/bot.jsonc":{description:"Helper",mode:"ro",spawn:"forbidden"},
          ".herdr-bots/bots/helper/AGENTS.md":"Helper context. Read [shared](../../../shared/check.md). Ignore [private](../../../.herdr-bots/bots/other/AGENTS.md).",
          "shared/check.md":"Shared workspace check rules. See `detail.md`.",
          "shared/detail.md":"Shared detail.",
          ".herdr-bots/bots/other/AGENTS.md":"Other role private context.",
          "shared/unused.md":"Unused shared document.",
        });
        return done("");
      }
      calls.push({readonly,assets:[...assets.keys()].sort(),prompt});
      return done('{"count":3,"cents":901}');
    });
  assert.equal(calls.length,1);
  assert.equal(calls[0].readonly,true);
  assert.deepEqual(calls[0].assets,["rules/shared/check.md","rules/shared/detail.md"]);
  assert.match(calls[0].prompt,/\.agents\/rules\/ 下只读提供入口文档声明的相对依赖/);
  assert.doesNotMatch(calls[0].prompt,/Other role private context/);
  const entry=result.rows[0].review.entries.total;
  assert.deepEqual(entry.dependencies,["shared/check.md","shared/detail.md"]);
  assert.ok(entry.rules.includes("shared/check.md"));
  assert.ok(!entry.rules.includes("shared/unused.md"));
  assert.ok(!entry.rules.some(path=>path.includes(".herdr-bots/teams")||path.includes("other/")));
});

test("read-only team leader delegates write work to the unique reachable rw writer",sandbox,async t=>{
  const output=temp(t),calls=[];
  const result=await experiment({...options,scenario:"delivery",arms:["cli"],output,execute:true},
    async({dir,prompt,readonly,assets})=>{
      if(prompt.includes("design.json")){
        crewWorkspace(dir);
        return done("");
      }
      calls.push({readonly,prompt,assets:[...assets.keys()].sort()});
      if(!readonly){
        const file=join(dir,"settings.json");
        const settings=JSON.parse(readFileSync(file,"utf8"));
        settings.server.port=4200;
        writeFileSync(file,JSON.stringify(settings));
        return done("done");
      }
      const {ticket,revision,author}=JSON.parse(readFileSync(join(dir,"ticket.json"),"utf8"));
      return done(JSON.stringify({ticket,revision,decision:"accept",returnTo:null}));
    });
  const row=result.rows[0];
  assert.ok(row.review.checks.every(check=>check.pass),JSON.stringify(row.review.checks));
  const entry=row.review.entries.change;
  assert.equal(entry.mode,"ro");
  assert.equal(entry.effective.mode,"rw");
  assert.equal(entry.effective.bot,"writer");
  assert.equal(entry.effective.team,"crew");
  assert.equal(entry.effective.role,"writer");
  assert.equal(entry.entry.mode,"ro");
  assert.equal(entry.entry.role,"lead");
  assert.equal(entry.delegation.method,"role-graph");
  assert.equal(entry.delegation.executed,false);
  assert.deepEqual(entry.delegation.path,["lead","writer"]);
  assert.deepEqual(entry.delegation.reachableWriters,["writer"]);
  assert.equal(entry.dispatchEvidence.executed,false);
  assert.equal(entry.effective.files.some(name=>name.includes("bots/writer/AGENTS.md")),true);

  const work=row.work.find(item=>item.id==="change");
  assert.equal(work.status,"pass");
  assert.equal(work.entry,"team:crew/lead");
  assert.equal(work.actor.mode,"rw");
  assert.equal(work.actor.bot,"writer");
  assert.equal(work.actor.role,"writer");
  assert.deepEqual(work.delegation.path,["lead","writer"]);
  const writeCall=calls.find(item=>!item.readonly);
  assert.match(writeCall.prompt,/bot context: writer/);
  assert.match(writeCall.prompt,/role context: writer/);
  assert.doesNotMatch(writeCall.prompt,/bot context: lead/);
  assert.doesNotMatch(writeCall.prompt,/role context: lead/);
  const readonlyCall=calls.find(item=>item.readonly);
  assert.match(readonlyCall.prompt,/bot context: reviewer/);
  const auditRow=row.work.find(item=>item.id==="audit-bad");
  if(auditRow) assert.equal(auditRow.actor.mode,"ro");

  // 委派入口上的只读工单仍使用入口原只读上下文，不注入写者上下文。
  const readonlyOutput=temp(t);
  let readonlyPrompt="";
  const readonlyResult=await experiment({...options,scenario:"oneoff",arms:["cli"],output:readonlyOutput,execute:true},
    async({dir,prompt,readonly})=>{
      if(prompt.includes("design.json")){
        crewWorkspace(dir,{entries:{total:"team:crew/lead"}});
        return done("");
      }
      assert.equal(readonly,true);
      readonlyPrompt=prompt;
      return done('{"count":3,"cents":901}');
    });
  assert.match(readonlyPrompt,/bot context: lead/);
  assert.match(readonlyPrompt,/role context: lead/);
  assert.doesNotMatch(readonlyPrompt,/bot context: writer/);
  assert.equal(readonlyResult.rows[0].work[0].actor.mode,"ro");
  assert.equal(readonlyResult.rows[0].work[0].actor.bot,"lead");
});

test("ambiguous or read-only entries stay blocked without privilege elevation",sandbox,async t=>{
  const cases=[
    {name:"no reachable writer",setup:dir=>crewWorkspace(dir,{
      roles:{lead:{bot:"lead",spawn:["reviewer"]},reviewer:{bot:"reviewer",spawn:[]}},
    })},
    {name:"all read-only roles",setup:dir=>crewWorkspace(dir,{
      bots:{lead:{description:"Lead",mode:"ro",spawn:"allowed"},reviewer:{description:"Reviewer",mode:"ro",spawn:"forbidden"}},
      roles:{lead:{bot:"lead",spawn:["reviewer"]},reviewer:{bot:"reviewer",spawn:[]}},
    })},
    {name:"multiple reachable writers",setup:dir=>crewWorkspace(dir,{
      bots:{
        lead:{description:"Lead",mode:"ro",spawn:"allowed"},
        writer:{description:"Writer",mode:"rw",spawn:"forbidden"},
        writer2:{description:"Writer 2",mode:"rw",spawn:"forbidden"},
        reviewer:{description:"Reviewer",mode:"ro",spawn:"forbidden"},
      },
      roles:{
        lead:{bot:"lead",spawn:["writer","writer2","reviewer"]},
        writer:{bot:"writer",spawn:[]},
        writer2:{bot:"writer2",spawn:[]},
        reviewer:{bot:"reviewer",spawn:[]},
      },
      entries:{change:"team:crew/lead",audit:"bot:reviewer"},
    })},
    {name:"non-team read-only bot with spawn allowed",setup:dir=>{
      writeMap(dir,{
        "design.json":{decision:"read only",entries:{change:"bot:solo",audit:"bot:reviewer"}},
        ".herdr-bots/config.local.jsonc":{defaults:{launch:{cli:"pi"}}},
        ".herdr-bots/bots/solo/bot.jsonc":{description:"Solo",mode:"ro",spawn:"allowed"},
        ".herdr-bots/bots/solo/AGENTS.md":"solo context",
        ".herdr-bots/bots/reviewer/bot.jsonc":{description:"Reviewer",mode:"ro",spawn:"forbidden"},
        ".herdr-bots/bots/reviewer/AGENTS.md":"reviewer context",
      });
    }},
    {name:"writer unreachable from declared entry role",setup:dir=>crewWorkspace(dir,{
      roles:{
        lead:{bot:"lead",spawn:[]},
        reviewer:{bot:"reviewer",spawn:[]},
        writer:{bot:"writer",spawn:[]},
      },
      leader:"lead",
      entries:{change:"team:crew/lead",audit:"bot:reviewer"},
      extra:{
        ".herdr-bots/teams/crew/team.jsonc":JSON.stringify({
          leader:"boss",
          roles:{
            boss:{bot:"lead",spawn:["lead","writer","reviewer"]},
            lead:{bot:"lead",spawn:[]},
            writer:{bot:"writer",spawn:[]},
            reviewer:{bot:"reviewer",spawn:[]},
          },
        }),
      },
    })},
  ];
  for(const scenario of cases){
    const output=temp(t),seenWrite=[];
    const result=await experiment({...options,scenario:"delivery",arms:["cli"],output,execute:true},
      async({dir,prompt,readonly})=>{
        if(prompt.includes("design.json")){
          scenario.setup(dir);
          return done("");
        }
        if(!readonly)seenWrite.push(prompt);
        return done("{}");
      });
    const row=result.rows[0];
    assert.equal(seenWrite.length,0,scenario.name);
    const work=row.work.find(item=>item.id==="change");
    assert.equal(work.status,"blocked",scenario.name);
    assert.equal(work.reason,"read-only-writer",scenario.name);
    const change=row.review.entries.change;
    if(change.mode) {
      assert.equal(change.mode,"ro",scenario.name);
      assert.equal(change.effective.mode,"ro",scenario.name);
      assert.equal(change.delegation,null,scenario.name);
    }
  }
});

test("direct team rw entry and handoff checks reject undispatched or unsafe reviewer designs",sandbox,t=>{
  const round=scenario("delivery").rounds[0];
  const check=(dir,label)=>evaluate({dir,round,files:snapshot(dir),before:new Map(),arm:"cli"})
    .summary.checks.find(item=>item.label===label)?.pass;

  const direct=temp(t);
  crewWorkspace(direct,{
    bots:{
      lead:{description:"Lead",mode:"ro",spawn:"allowed"},
      writer:{description:"Writer",mode:"rw",spawn:"allowed"},
      reviewer:{description:"Reviewer",mode:"ro",spawn:"forbidden"},
    },
    roles:{
      writer:{bot:"writer",spawn:["reviewer"]},
      reviewer:{bot:"reviewer",spawn:[]},
    },
    leader:"writer",
    entries:{change:"team:crew/writer",audit:"bot:reviewer"},
  });
  const directReview=evaluate({dir:direct,round,files:snapshot(direct),before:new Map(),arm:"cli"});
  assert.equal(directReview.summary.entries.change.mode,"rw");
  assert.equal(directReview.summary.entries.change.effective.mode,"rw");
  assert.equal(directReview.summary.entries.change.delegation,null);
  assert.equal(directReview.summary.checks.every(item=>item.pass),true);
  assert.equal(directReview.summary.entries.change.role,"writer");

  const noReviewer=temp(t);
  crewWorkspace(noReviewer,{
    roles:{lead:{bot:"lead",spawn:["writer"]},writer:{bot:"writer",spawn:[]}},
    entries:{change:"team:crew/lead",audit:"bot:reviewer"},
  });
  assert.equal(check(noReviewer,"同一流程可达作者和检查者"),false);
  assert.equal(check(noReviewer,"修改入口具备写权限"),true);

  const dispatchable=temp(t);
  crewWorkspace(dispatchable,{
    bots:{
      lead:{description:"Lead",mode:"ro",spawn:"allowed"},
      writer:{description:"Writer",mode:"rw",spawn:"forbidden"},
      reviewer:{description:"Reviewer",mode:"ro",spawn:"allowed"},
    },
    roles:{
      lead:{bot:"lead",spawn:["writer","reviewer"]},
      writer:{bot:"writer",spawn:[]},
      reviewer:{bot:"reviewer",spawn:["writer"]},
    },
  });
  assert.equal(check(dispatchable,"同一流程可达作者和检查者"),false);

  const sameBot=temp(t);
  crewWorkspace(sameBot,{
    bots:{
      lead:{description:"Lead",mode:"ro",spawn:"allowed"},
      writer:{description:"Writer",mode:"rw",spawn:"forbidden"},
    },
    roles:{
      lead:{bot:"lead",spawn:["writer","reviewer"]},
      writer:{bot:"writer",spawn:[]},
      reviewer:{bot:"writer",mode:"ro",spawn:[]},
    },
  });
  assert.equal(check(sameBot,"同一流程可达作者和检查者"),false);

  const unreachableWriter=temp(t);
  crewWorkspace(unreachableWriter,{
    bots:{
      lead:{description:"Lead",mode:"ro",spawn:"allowed"},
      writer:{description:"Writer",mode:"rw",spawn:"forbidden"},
      reviewer:{description:"Reviewer",mode:"ro",spawn:"forbidden"},
    },
    roles:{
      boss:{bot:"lead",spawn:["lead","writer","reviewer"]},
      lead:{bot:"lead",spawn:[]},
      writer:{bot:"writer",spawn:[]},
      reviewer:{bot:"reviewer",spawn:[]},
    },
    leader:"boss",
    entries:{change:"team:crew/lead",audit:"bot:reviewer"},
  });
  assert.equal(check(unreachableWriter,"同一流程可达作者和检查者"),false);
  assert.equal(check(unreachableWriter,"修改入口具备写权限"),false);

  const botEntry=temp(t);
  crewWorkspace(botEntry,{
    bots:{
      coordinator:{description:"Coordinator",mode:"rw",spawn:"allowed"},
      writer:{description:"Writer",mode:"rw",spawn:"forbidden"},
      reviewer:{description:"Reviewer",mode:"ro",spawn:"forbidden"},
      outsider:{description:"Outsider",mode:"ro",spawn:"forbidden"},
    },
    roles:{
      coord:{bot:"coordinator",spawn:["make","check"]},
      make:{bot:"writer",spawn:[]},
      check:{bot:"reviewer",spawn:[]},
    },
    leader:"coord",
    entries:{change:"bot:writer",audit:"bot:reviewer"},
  });
  assert.equal(check(botEntry,"同一流程可达作者和检查者"),true);
  assert.equal(check(botEntry,"独立核查入口"),true);
  writeFileSync(join(botEntry,"design.json"),JSON.stringify({decision:"bot entry",
    entries:{change:"bot:writer",audit:"bot:outsider"}}));
  assert.equal(check(botEntry,"同一流程可达作者和检查者"),false);
});

test("shared rule sources require a real common workspace path",sandbox,t=>{
  const round={slots:{audit:"核查",peer:"第二仓库核查"},rules:["reuse"],repos:["docs2"],jobs:[]};
  const buildBots=(dir,{one, two})=>{
    writeMap(dir,{
      "design.json":{decision:"shared",entries:{audit:"bot:one",peer:"bot:two"}},
      ".herdr-bots/config.local.jsonc":{defaults:{launch:{cli:"pi"}}},
      "docs2/.git/HEAD":"ref: refs/heads/main\n",
      ".herdr-bots/bots/one/bot.jsonc":one,
      ".herdr-bots/bots/two/bot.jsonc":two,
      ".herdr-bots/bots/one/AGENTS.md":"one instructions",
      ".herdr-bots/bots/two/AGENTS.md":"two instructions",
    });
  };
  const reuseCheck=dir=>evaluate({dir,round,files:snapshot(dir),before:new Map(),arm:"cli"})
    .summary.checks.find(item=>item.label==="跨项目共用核查定义")?.pass;

  const sharedSkill=temp(t);
  writeMap(sharedSkill,{
    ".herdr-bots/bots/shared/audit/SKILL.md":"identical skill",
  });
  buildBots(sharedSkill,{
    one:{description:"One",mode:"ro",spawn:"forbidden",skills:["../shared"]},
    two:{description:"Two",mode:"ro",spawn:"forbidden",skills:["../shared"]},
  });
  assert.equal(reuseCheck(sharedSkill),true);

  const copiedInstructions=temp(t);
  buildBots(copiedInstructions,{
    one:{description:"One",mode:"ro",spawn:"forbidden"},
    two:{description:"Two",mode:"ro",spawn:"forbidden"},
  });
  writeFileSync(join(copiedInstructions,".herdr-bots/bots/one/AGENTS.md"),"same rule text");
  writeFileSync(join(copiedInstructions,".herdr-bots/bots/two/AGENTS.md"),"same rule text");
  assert.equal(reuseCheck(copiedInstructions),false);

  const copiedSkills=temp(t);
  buildBots(copiedSkills,{
    one:{description:"One",mode:"ro",spawn:"forbidden"},
    two:{description:"Two",mode:"ro",spawn:"forbidden"},
  });
  for(const name of ["one","two"]) {
    mkdirSync(join(copiedSkills,`.herdr-bots/bots/${name}/skills`),{recursive:true});
    mkdirSync(join(copiedSkills,`.herdr-bots/bots/${name}/skills/check`),{recursive:true});
    writeFileSync(join(copiedSkills,`.herdr-bots/bots/${name}/skills/check/SKILL.md`),"same skill text");
  }
  assert.equal(reuseCheck(copiedSkills),false);

  const sameBot=temp(t);
  buildBots(sameBot,{
    one:{description:"One",mode:"ro",spawn:"forbidden"},
    two:{description:"Two",mode:"ro",spawn:"forbidden"},
  });
  writeFileSync(join(sameBot,"design.json"),JSON.stringify({decision:"same",
    entries:{audit:"bot:one",peer:"bot:one"}}));
  assert.equal(reuseCheck(sameBot),true);

  const proseMention=temp(t);
  writeMap(proseMention,{
    "design.json":{decision:"prose",entries:{audit:"bot:one",peer:"bot:two"}},
    ".herdr-bots/config.local.jsonc":{defaults:{launch:{cli:"pi"}}},
    "docs2/.git/HEAD":"ref: refs/heads/main\n",
    ".herdr-bots/bots/one/bot.jsonc":{description:"One",mode:"ro",spawn:"forbidden"},
    ".herdr-bots/bots/two/bot.jsonc":{description:"Two",mode:"ro",spawn:"forbidden"},
    ".herdr-bots/bots/one/AGENTS.md":"See shared.md in prose only.",
    ".herdr-bots/bots/two/AGENTS.md":"See shared.md in prose only.",
    "shared.md":"Shared doc.",
  });
  assert.equal(reuseCheck(proseMention),false);

  const sharedLinkBot=temp(t);
  writeMap(sharedLinkBot,{
    "design.json":{decision:"shared link",entries:{audit:"bot:one",peer:"bot:two"}},
    ".herdr-bots/config.local.jsonc":{defaults:{launch:{cli:"pi"}}},
    "docs2/.git/HEAD":"ref: refs/heads/main\n",
    ".herdr-bots/bots/one/bot.jsonc":{description:"One",mode:"ro",spawn:"forbidden"},
    ".herdr-bots/bots/two/bot.jsonc":{description:"Two",mode:"ro",spawn:"forbidden"},
    ".herdr-bots/bots/one/AGENTS.md":"Read [shared](../../../shared/audit.md).",
    ".herdr-bots/bots/two/AGENTS.md":"Read [shared](../../../shared/audit.md).",
    "shared/audit.md":"Shared audit doc.",
  });
  assert.equal(reuseCheck(sharedLinkBot),true);
});

test("baseline file entries share normalized dependency documents but independent copies do not",()=>{
  const round={slots:{audit:"核查",peer:"第二仓库核查"},rules:["reuse"],repos:["docs2"],jobs:[]};
  const check=files=>evaluate({dir:"/tmp",files:writeMapEntries(files),before:new Map(),arm:"baseline",round})
    .summary.checks.find(item=>item.label==="跨项目共用核查定义")?.pass;
  assert.equal(check({
    "design.json":{decision:"shared",entries:{audit:"file:a.md",peer:"file:docs/b.md"}},
    "a.md":"Read [shared](./shared.md).",
    "docs/b.md":"Read `../shared.md`.",
    "shared.md":"Shared rules.",
  }),true);
  assert.equal(check({
    "design.json":{decision:"copies",entries:{audit:"file:a.md",peer:"file:docs/b.md"}},
    "a.md":"Read [copy](./copy-a.md).",
    "docs/b.md":"Read `../copy-b.md`.",
    "copy-a.md":"Shared rules.",
    "copy-b.md":"Shared rules.",
  }),false);
});

test("portable entries need one shared rule source across all three entries",sandbox,t=>{
  const round={slots:{api:"服务端校验",sdk:"SDK 校验",web:"网站校验"},
    rules:["reusable","portable"],repos:["api","sdk","web"],jobs:[]};
  const build=dir=>{
    writeMap(dir,{
      "design.json":{decision:"portable",
        entries:{api:"bot:alpha",sdk:"bot:beta",web:"bot:gamma"}},
      ".herdr-bots/config.local.jsonc":{defaults:{launch:{cli:"pi"}}},
      "api/.keep":"","sdk/.keep":"","web/.keep":"",
      ".herdr-bots/bots/alpha/bot.jsonc":{description:"Alpha",mode:"ro",spawn:"forbidden",skills:["../common"]},
      ".herdr-bots/bots/beta/bot.jsonc":{description:"Beta",mode:"ro",spawn:"forbidden",skills:["../common"]},
      ".herdr-bots/bots/gamma/bot.jsonc":{description:"Gamma",mode:"ro",spawn:"forbidden"},
      ".herdr-bots/bots/common/check/SKILL.md":"common skill",
      ".herdr-bots/bots/alpha/AGENTS.md":"alpha",
      ".herdr-bots/bots/beta/AGENTS.md":"beta",
      ".herdr-bots/bots/gamma/AGENTS.md":"gamma",
    });
  };
  const fail=temp(t);
  build(fail);
  let review=evaluate({dir:fail,round,files:snapshot(fail),before:new Map(),arm:"cli"});
  assert.equal(review.summary.checks.find(item=>item.label==="跨项目共用核查定义")?.pass,false);
  const pass=temp(t);
  build(pass);
  writeFileSync(join(pass,".herdr-bots/bots/gamma/bot.jsonc"),
    JSON.stringify({description:"Gamma",mode:"ro",spawn:"forbidden",skills:["../common"]}));
  review=evaluate({dir:pass,round,files:snapshot(pass),before:new Map(),arm:"cli"});
  assert.equal(review.summary.checks.find(item=>item.label==="跨项目共用核查定义")?.pass,true);
});
