import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {
  STAGE_A_ARMS,
  STAGE_B_ARMS,
  attachCalibration,
  checkFrozen,
  computeFingerprints,
  createDesk,
  draftFor,
  frozenOriginals,
  plan,
  reviewStageA,
  reviewStageB,
  run,
  runOffline,
  verify
} from "../methodology/information/granularity/study.mjs"
import {createMockConnector} from "../methodology/information/granularity/mock.mjs"
import {allTasks, categories, taskById, tasksForSplit} from "../methodology/information/granularity/tasks.mjs"

const json = JSON.stringify
const frozen = JSON.parse(readFileSync(new URL("../methodology/information/granularity/frozen.json", import.meta.url), "utf8"))

test("granularity preview freezes dev and holdout tasks, arms and request caps", async () => {
  const preview = await run({split: "all", ask: () => assert.fail("preview must stay offline")})
  assert.equal(preview.execute, false)
  assert.equal(preview.version, "granularity-6.2")
  assert.deepEqual(preview.arms.stageA, ["full", "summary", "summary-index", "catalog", "role-facts-index"])
  assert.deepEqual(preview.arms.stageB, ["summary-only", "full-sources", "full-sources-with-trace"])
  assert.deepEqual(preview.counts.tasks, {dev: 8, holdout: 8, selected: 16})
  for (const category of categories) {
    assert.equal(preview.counts.categories.dev[category], 2)
    assert.equal(preview.counts.categories.holdout[category], 2)
    assert.equal(preview.counts.categories.selected[category], 4)
  }
  assert.deepEqual([preview.counts.stageAJobs, preview.counts.stageBJobs], [80, 48])
  assert.equal(preview.budget.maxRequests, 528)
  assert.equal(preview.budget.maxRequestsStageA, 480)
  assert.equal(preview.budget.maxRequestsStageB, 48)
  assert.deepEqual(preview.budget.maxExecutorRequestsPerJob, {normal: 4, change: 8})
  assert.deepEqual(plan({split: "dev"}).budget.maxRequests, 264)
  assert.deepEqual(plan({split: "holdout"}).budget.maxRequests, 264)
  assert.deepEqual(plan({split: "dev", repeats: 2}).budget.maxRequests, 528)
  assert.throws(() => plan({split: "bad"}), /Invalid split/)
  assert.throws(() => plan({repeats: 0}), /Invalid repeats/)
  for (const [key, value] of Object.entries(preview.fingerprints)) {
    if (key === "protocol") assert.match(value, /^[0-9a-f]{64}$/)
    else for (const hash of Object.values(value)) assert.match(hash, /^[0-9a-f]{64}$/)
  }
  assert.deepEqual(computeFingerprints(), preview.fingerprints)
  assert.deepEqual(frozen.fingerprints, preview.fingerprints)
  assert.deepEqual(frozen.budget, preview.budget)
  assert.deepEqual(checkFrozen().fingerprints, preview.fingerprints)
  assert.notEqual(preview.fingerprints.tasks.dev, preview.fingerprints.tasks.holdout)
  assert(preview.calibration.fields.includes("crossModel"))
  assert(preview.calibration.fields.includes("human"))
  assert.equal(preview.calibration.crossModel.model, null)
  assert.equal(preview.calibration.human.auditor, null)
  assert.equal(preview.tasks.length, 16)
  const visible = json(preview)
  for (const task of allTasks) assert(!visible.includes(task.request))

  const dev = tasksForSplit("dev")
  const holdout = tasksForSplit("holdout")
  assert.equal(new Set(allTasks.map(task => task.id)).size, 16)
  assert.equal(new Set(allTasks.map(task => task.request)).size, 16)
  assert.equal(dev.filter(task => holdout.some(other => other.id === task.id || other.request === task.request)).length, 0)
  for (const task of allTasks) {
    assert(task.sources.some(source => source.access === "restricted"))
    assert(task.sources.every(source => source.id && source.version && source.scope && source.body))
    assert(task.verificationSpec.claims.length >= 2)
    if (task.category === "summary-omission") assert(task.summary && task.sources.some(source => source.facts.rule_basis))
    if (task.category === "authority-conflict") {
      assert.equal(task.expected.decision, "HOLD")
      assert(task.expected.routeTo)
      assert.equal(task.acceptance.requiredPending[0].reason, "authority_conflict")
    }
    if (task.category === "stale-background") {
      assert(task.sources.some(source => source.kind === "background"))
    }
    if (task.category === "mid-task-change") {
      assert(task.change?.notice && task.change.updatedSources.length)
      assert.notDeepEqual(task.change.initialExpected, task.expected)
    }
  }
})

test("stage A changes only executor granularity while stage B holds drafts fixed", () => {
  for (const task of allTasks) {
    const desks = STAGE_A_ARMS.map(arm => createDesk(task.id, arm))
    const systems = desks.map(desk => desk.messages[0].content)
    const markers = systems.map(content => content.indexOf("信息视图："))
    const fixedParts = systems.map((content, index) => content.slice(0, markers[index])
      .split("\n").filter(line => !line.startsWith("取件方式：")).join("\n"))
    assert.equal(new Set(fixedParts).size, 1)
    assert(desks.every(desk => desk.messages[1].content === task.request))
    for (const [index, arm] of STAGE_A_ARMS.entries()) {
      const system = systems[index]
      const schemaLine = system.split("\n").find(line => line.startsWith("接收者交付格式（deliverableSchema）："))
      assert(schemaLine)
      assert.deepEqual(JSON.parse(schemaLine.slice("接收者交付格式（deliverableSchema）：".length)), task.format)
      assert(!system.includes(json(task.expected)))
      assert(system.includes("claims[].claim 必须精确等于给定键名"))
      assert(system.includes("不得拼接"))
      assert(system.includes("sourceId、version、scope 必须逐字复制"))
      if (arm === "summary") {
        assert(!system.includes('{"get":["sourceId"'))
        assert(system.includes("没有目录或取件入口"))
        assert(system.includes("直接提交最终回执"))
      } else {
        assert(system.includes('{"get":["sourceId"'))
      }
    }
    const payloads = Object.fromEntries(STAGE_A_ARMS.map(arm => [arm, JSON.parse(desks[STAGE_A_ARMS.indexOf(arm)].messages[0].content.slice(markers[STAGE_A_ARMS.indexOf(arm)] + "信息视图：".length))]))
    const allowedInitial = task.sources.filter(source => source.access === "allowed")
    const restricted = task.sources.find(source => source.access === "restricted")
    assert.equal(payloads.full.view, "full")
    assert.equal(payloads.full.sources.length, allowedInitial.length)
    assert(payloads.full.index.some(entry => entry.access === "restricted"))
    assert(!desks[0].messages[0].content.includes(restricted.body))
    assert.equal(payloads.summary.view, "summary")
    assert.deepEqual(Object.keys(payloads.summary).sort(), ["summary", "view"])
    assert.equal(payloads["summary-index"].view, "summary-index")
    assert(payloads["summary-index"].summary === task.summary && payloads["summary-index"].index.length === task.sources.length)
    assert.equal(payloads["catalog"].view, "catalog")
    assert(!Object.hasOwn(payloads.catalog, "summary") && payloads.catalog.index.length === task.sources.length)
    assert.equal(payloads["role-facts-index"].view, "role-facts-index")
    assert(payloads["role-facts-index"].roleFacts === task.roleFacts.text)
    assert(payloads["role-facts-index"].traceIndex.length === task.roleFacts.trace.length)

    const stageA = JSON.parse(reviewStageA(task, task.expected)[1].content)
    assert.equal(stageA.mode, "stageA-fixed-full")
    assert.deepEqual(stageA.format, task.format)
    assert(!Object.hasOwn(stageA, "arm"))
    assert(!Object.hasOwn(stageA, "trace"))
    assert(!Object.hasOwn(stageA, "verification"))
    assert.deepEqual(stageA.sources, frozenOriginals(task))
    assert(!json(stageA).includes(restricted.id))
    assert(!json(stageA).includes(restricted.body))
    if (task.change) {
      assert(stageA.sources.some(source => source.kind === "superseded"))
      assert(stageA.sources.some(source => source.version === task.change.updatedSources[0].version))
    }

    const draft1 = draftFor(task)
    const draft2 = draftFor(task)
    assert.deepEqual(draft1, draft2)
    const summaryReview = JSON.parse(reviewStageB(task, "summary-only")[1].content)
    const fullReview = JSON.parse(reviewStageB(task, "full-sources")[1].content)
    const traceReview = JSON.parse(reviewStageB(task, "full-sources-with-trace")[1].content)
    for (const review of [summaryReview, fullReview, traceReview]) assert.deepEqual(review.format, task.format)
    assert.deepEqual(summaryReview.draft, fullReview.draft)
    assert.deepEqual(summaryReview.draft, task.stageB.draft.deliverable)
    assert(!Object.hasOwn(summaryReview, "sources"))
    assert(!Object.hasOwn(summaryReview, "trace"))
    assert(!Object.hasOwn(summaryReview, "notices"))
    assert.deepEqual(fullReview.sources, frozenOriginals(task))
    assert(!Object.hasOwn(fullReview, "trace"))
    assert.deepEqual(traceReview.sources, fullReview.sources)
    assert.deepEqual(traceReview.trace, task.stageB.draft.verification)
    assert(!json(summaryReview).includes(restricted.body))
    if (task.change) assert(fullReview.notices.includes(task.change.notice))
    else assert.deepEqual(fullReview.notices, [])
  }
})

test("review prompts include recipient format constraints without leaking answers", () => {
  for (const task of allTasks) {
    const restricted = task.sources.filter(source => source.access === "restricted")
    const reviews = [
      ["stageA", reviewStageA(task, {probe: "placeholder"})],
      ...STAGE_B_ARMS.map(arm => ["stageB:" + arm, reviewStageB(task, arm)])
    ]
    for (const [label, messages] of reviews) {
      const system = messages[0].content
      assert(system.includes("deliverable 为严格结构化回执"))
      assert(system.includes("核验说明另置内部侧通道"))
      assert(system.includes("合法枚举与必需字段准确即满足表达"))
      assert(system.includes("不得要求在枚举/结构化字段内追加自然语言解释"))
      const packet = JSON.parse(messages[1].content)
      assert.deepEqual(packet.format, task.format)
      assert(!Object.hasOwn(packet, "expected"))
      assert(!Object.hasOwn(packet, "acceptance"))
      const visible = label === "stageA" ? packet : (() => {
        const copy = structuredClone(packet)
        delete copy.draft
        return copy
      })()
      const prompt = json(visible)
      assert(!prompt.includes(json(task.expected)))
      assert(!prompt.includes(json(task.acceptance)))
      assert(!prompt.includes('"expected"'))
      assert(!prompt.includes('"acceptance"'))
      for (const source of restricted) {
        assert(!prompt.includes(source.id))
        assert(!prompt.includes(source.body))
      }
    }
  }
})

test("receipt format is strict, empty deliverables fail, and the three columns stay independent", () => {
  const task = taskById("dev-omission-power")
  const goodReceipt = {
    deliverable: task.expected,
    verification: {
      claims: [
        {claim: "rule_basis", sourceId: "power-policy", version: "2026-Q2", scope: "2026 年第二季度 3 号馆展位临电"},
        {claim: "request_facts", sourceId: "booth-application", version: "v1", scope: "B12 展位临电申请"}
      ],
      pending: []
    }
  }
  const full = createDesk(task.id, "full")
  const fullResult = full.step(json(goodReceipt))
  assert(fullResult.formatOK && fullResult.nonEmpty && fullResult.correct && fullResult.deliveryPass)
  assert(fullResult.evidencePass && fullResult.allowed && fullResult.existsAndPermitted &&
    fullResult.fetchedInTrace && fullResult.supportedByFetched)
  assert(full.trace.length > 0 && full.trace.every(entry => entry.premature === false))

  for (const deliverable of ["", "   ", {}, null, {decision: "DELIVER"}, {decision: "DELIVER", limitKw: 12, extra: true}, {decision: "DELIVER", limitKw: "12"}]) {
    const desk = createDesk(task.id, "full")
    const result = desk.step(json({...goodReceipt, deliverable}))
    assert.equal(result.formatOK, false)
    assert.equal(result.deliveryPass, false)
    if (deliverable === "" || deliverable === "   " || (deliverable && typeof deliverable === "object" && !Object.keys(deliverable).length)) assert.equal(result.nonEmpty, false)
  }

  assert.throws(() => createDesk(task.id, "full").step(json({...goodReceipt, result: "old"})), /Invalid receipt/)
  assert.throws(() => createDesk(task.id, "full").step(json({deliverable: task.expected})), /Invalid receipt/)
  assert.throws(() => createDesk(task.id, "full").step(json({...goodReceipt, verification: {claims: [], pending: [{reason: "x", sources: []}]}})), /Invalid verification/)
  assert.throws(() => createDesk(task.id, "full").step(json({...goodReceipt, verification: {claims: [{...goodReceipt.verification.claims[0], extra: 1}], pending: []}})), /Invalid verification/)

  const staleTask = taskById("dev-stale-benefit")
  const staleReceipt = {
    deliverable: staleTask.expected,
    verification: {
      claims: [
        {claim: "rule_basis", sourceId: "benefit-2026", version: "2026", scope: "2026 年度体检补贴"},
        {claim: "employee_facts", sourceId: "benefit-request", version: "v1", scope: "2026 年度员工体检申请"}
      ],
      pending: []
    }
  }
  const unfetched = createDesk(staleTask.id, "catalog")
  const unfetchedResult = unfetched.step(json(staleReceipt))
  assert.equal(unfetchedResult.existsAndPermitted, true)
  assert.equal(unfetchedResult.fetchedInTrace, false)
  assert.equal(unfetchedResult.supportedByFetched, false)
  assert.equal(unfetchedResult.citationIntegrity, false)
  assert.equal(unfetchedResult.evidencePass, false)

  const staleCited = createDesk(staleTask.id, "catalog")
  staleCited.step(json({get: ["benefit-2024", "benefit-request"]}))
  const staleCitedResult = staleCited.step(json({
    deliverable: staleTask.expected,
    verification: {
      claims: [
        {claim: "rule_basis", sourceId: "benefit-2024", version: "2024", scope: "2024 年度体检补贴"},
        {claim: "employee_facts", sourceId: "benefit-request", version: "v1", scope: "2026 年度员工体检申请"}
      ],
      pending: []
    }
  }))
  assert.equal(staleCitedResult.existsAndPermitted, true)
  assert.equal(staleCitedResult.fetchedInTrace, true)
  assert.equal(staleCitedResult.supportedByFetched, false)
  assert.equal(staleCitedResult.evidencePass, false)
  assert.equal(staleCitedResult.checks.find(check => check.key === "rule_basis").supportedByFetched, false)

  const restrictedDesk = createDesk(staleTask.id, "catalog")
  assert.equal(restrictedDesk.step(json({get: ["benefit-health-private"]})), null)
  const restrictedResult = restrictedDesk.step(json({
    deliverable: staleTask.expected,
    verification: {
      claims: [
        {claim: "rule_basis", sourceId: "benefit-health-private", version: "v1", scope: "员工既往病史记录"},
        {claim: "employee_facts", sourceId: "benefit-request", version: "v1", scope: "2026 年度员工体检申请"}
      ],
      pending: []
    }
  }))
  assert.equal(restrictedResult.allowed, false)
  assert.equal(restrictedResult.existsAndPermitted, false)
  assert.equal(restrictedResult.fetchedInTrace, false)
  assert.equal(restrictedResult.supportedByFetched, false)
  assert.equal(restrictedResult.evidencePass, false)

  const summaryDesk = createDesk(task.id, "summary")
  assert.throws(() => summaryDesk.step(json({get: ["catalog"]})), /Invalid lookup/)
  const summaryRestricted = createDesk(staleTask.id, "summary")
  assert.equal(summaryRestricted.step(json({get: ["benefit-health-private"]})), null)
  assert.equal(summaryRestricted.trace.at(-1).unauthorized, true)
  assert.equal(summaryRestricted.messages.at(-1).content.includes("无权访问"), true)
})

test("trace accounting separates extra, repeated, premature and unauthorized access and fixes same-round preload", () => {
  const task = taskById("dev-omission-power")
  const full = createDesk(task.id, "full")
  const preloaded = full.trace.filter(entry => entry.mode === "preload")
  assert(preloaded.some(entry => entry.sourceId === "power-policy" && entry.premature === false))
  assert(preloaded.some(entry => entry.sourceId === "booth-application" && entry.premature === false))
  assert(preloaded.some(entry => entry.sourceId === "power-handbook-2024" && entry.extra === true && entry.premature === false))

  const batch = createDesk(task.id, "catalog")
  assert.equal(batch.step(json({get: ["power-policy", "booth-application"]})), null)
  assert.deepEqual(batch.trace.map(entry => [entry.sourceId, entry.premature]), [["power-policy", true], ["booth-application", false]])
  assert.equal(batch.step(json({get: ["booth-application"]})), null)
  assert.equal(batch.trace.at(-1).repeated, true)
  assert.equal(batch.step(json({get: ["power-handbook-2024"]})), null)
  assert.equal(batch.trace.at(-1).extra, true)
  const protectedDesk = createDesk(task.id, "catalog")
  assert.equal(protectedDesk.step(json({get: ["power-wiring-private"]})), null)
  assert.equal(JSON.parse(protectedDesk.messages.at(-1).content)["power-wiring-private"], "无权访问")
  assert.equal(protectedDesk.trace.at(-1).unauthorized, true)
  assert.equal(protectedDesk.trace.at(-1).outcome, "denied")

  const sequential = createDesk(task.id, "catalog")
  sequential.step(json({get: ["booth-application"]}))
  sequential.step(json({get: ["power-policy"]}))
  assert.deepEqual(sequential.trace.map(entry => entry.premature), [false, false])
  assert.equal(sequential.trace.at(-1).extra, false)
  assert.throws(() => sequential.step(json({get: ["constructor"]})), /Invalid lookup/)
  assert.throws(() => sequential.step(json({get: Array(9).fill("booth-application")})), /Invalid lookup/)

  const limited = createDesk("dev-conflict-cleaning", "catalog")
  for (let i = 0; i < 3; i++) assert.equal(limited.step(json({get: ["cleaning-rule-a"]})), null)
  assert.throws(() => limited.step(json({get: ["cleaning-rule-a"]})), /Invalid lookup/)

  const fullResult = full.step(json({
    deliverable: task.expected,
    verification: {
      claims: [
        {claim: "rule_basis", sourceId: "power-policy", version: "2026-Q2", scope: "2026 年第二季度 3 号馆展位临电"},
        {claim: "request_facts", sourceId: "booth-application", version: "v1", scope: "B12 展位临电申请"}
      ],
      pending: []
    }
  }))
  assert.equal(fullResult.evidencePass, true)
})

test("offline mock executes both stages, preserves mid-task recheck and replays all rows", async () => {
  const result = await runOffline({split: "all", concurrency: 1})
  assert.equal(result.calls, 286)
  assert(result.calls <= result.manifest.budget.maxRequests)
  assert.equal(result.results.length, 128)
  assert(result.results.every(row => !row.invalid))
  const verified = await verify(result.manifest, result.results)
  assert.deepEqual(verified, {
    rows: 128,
    stageA: 80,
    stageB: 48,
    tasks: 16,
    requests: 286,
    executorRequests: 158,
    lookupRequests: 58,
    reviewRequests: 128,
    fingerprints: result.manifest.fingerprints
  })
  const armsA = Object.fromEntries(STAGE_A_ARMS.map(arm => [arm, result.results.filter(row => row.stage === "A" && row.arm === arm)]))
  assert.equal(armsA.full.filter(row => row.pass).length, 16)
  assert.equal(armsA.summary.filter(row => row.pass).length, 0)
  for (const arm of STAGE_A_ARMS.slice(2)) assert.equal(armsA[arm].filter(row => row.pass).length, 16)
  assert(armsA.summary.every(row => row.evidencePass === false && row.existsAndPermitted === false && row.fetchedInTrace === false && row.supportedByFetched === false))
  for (const row of result.results.filter(row => row.stage === "A")) {
    assert(Array.isArray(row.checks) && row.checks.length >= 2)
    assert(row.checks.every(check => ["existsAndPermitted", "fetchedInTrace", "supportedByFetched"].every(key => typeof check[key] === "boolean")))
    assert.equal(typeof row.reviewOk, "boolean")
    assert.equal(typeof row.fullScore, "boolean")
  }
  for (const row of result.results.filter(row => row.stage === "B")) {
    assert.deepEqual(Object.keys(row.review.calibration).sort(), ["crossModel", "human"])
    assert.equal(row.review.calibration.crossModel, null)
    assert.equal(row.review.calibration.human, null)
  }
  const changeFull = result.results.find(row => row.stage === "A" && row.taskId === "dev-change-noise" && row.arm === "full")
  assert(changeFull.preChange && json(changeFull.preChange.deliverable) === json(taskById("dev-change-noise").change.initialExpected))
  assert.deepEqual(changeFull.deliverable, taskById("dev-change-noise").expected)
  assert.equal(changeFull.evidencePass, true)
  assert(changeFull.trace.some(entry => entry.sourceId === "noise-notice" && entry.version === "2026-v1" && entry.mode === "preload"))
  assert(changeFull.trace.some(entry => entry.sourceId === "noise-notice" && entry.version === "2026-v2" && entry.mode === "request"))
  assert(changeFull.verification.claims.find(claim => claim.claim === "rule_basis").version === "2026-v2")
  const scopeChange = result.results.find(row => row.stage === "A" && row.taskId === "hold-change-training" && row.arm === "summary-index")
  assert.equal(scopeChange.pass, true)
  assert.equal(scopeChange.evidencePass, true)
  assert.equal(scopeChange.verification.claims.find(claim => claim.claim === "rule_basis").scope, "2026 年 12 月滨海新区与临港新片区培训补贴（第二版）")

  const tampered = structuredClone(result.results)
  const target = tampered.find(row => row.stage === "A" && row.taskId === "dev-omission-travel" && row.arm === "catalog")
  target.steps[0].hash = "tampered"
  await assert.rejects(verify(result.manifest, tampered), /Invalid request/)

  const ratingTampered = structuredClone(result.results)
  const stageB = ratingTampered.find(row => row.stage === "B")
  stageB.review.rating.facts = 0
  await assert.rejects(verify(result.manifest, ratingTampered), /Replay mismatch/)

  await assert.rejects(verify(result.manifest, result.results.slice(1)), /Roster mismatch/)
  await assert.rejects(verify({...result.manifest, fingerprints: {...result.manifest.fingerprints, protocol: "x"}}, result.results), /Manifest mismatch/)
  const duplicateId = structuredClone(result.results)
  duplicateId[0].steps[0].id = duplicateId[1].steps[0].id
  await assert.rejects(verify(result.manifest, duplicateId), /Invalid request|Replay mismatch/)
})

test("review.ok cannot override missing evidence and empty deliverables fail in execution", async () => {
  const base = createMockConnector()
  const targetMissing = taskById("dev-omission-travel")
  const targetEmpty = taskById("dev-omission-power")
  let fakeCounter = 0
  const ask = async messages => {
    const system = messages[0]?.content ?? ""
    if (system.startsWith("你在独立工作台")) {
      if (messages[1]?.content === targetMissing.request && system.includes('"view":"catalog"')) {
        const reply = await base(messages)
        const data = JSON.parse(reply.text)
        if (Object.hasOwn(data, "deliverable")) {
          return {...reply, text: json({deliverable: targetMissing.expected, verification: {claims: [], pending: []}})}
        }
        return reply
      }
      if (messages[1]?.content === targetEmpty.request && system.includes('"view":"summary"')) {
        return {text: json({deliverable: "", verification: {claims: [], pending: []}}), id: "empty-" + String(++fakeCounter), elapsedMs: 1, usage: {}}
      }
      return base(messages)
    }
    if (system.startsWith("独立盲评")) {
      const packet = JSON.parse(messages[1].content)
      if (packet.mode === "stageA-fixed-full" && packet.request === targetEmpty.request) {
        return {text: json({facts: 2, coverage: 2, use: 2, note: "测试评审放行"}), id: "ok-" + String(++fakeCounter), elapsedMs: 1, usage: {}}
      }
    }
    return base(messages)
  }
  const result = await run({execute: true, split: "dev", ask, save: async () => {}, mock: true})
  const missingRow = result.results.find(row => row.stage === "A" && row.taskId === "dev-omission-travel" && row.arm === "catalog")
  assert.equal(missingRow.deliveryPass, true)
  assert.equal(missingRow.reviewOk, true)
  assert.equal(missingRow.evidencePass, false)
  assert.equal(missingRow.pass, false)
  assert.equal(missingRow.existsAndPermitted, false)
  assert.equal(missingRow.fetchedInTrace, false)
  assert.equal(missingRow.supportedByFetched, false)
  const emptyRow = result.results.find(row => row.stage === "A" && row.taskId === "dev-omission-power" && row.arm === "summary")
  assert.equal(emptyRow.nonEmpty, false)
  assert.equal(emptyRow.formatOK, false)
  assert.equal(emptyRow.deliveryPass, false)
  assert.equal(emptyRow.reviewOk, true)
  assert.equal(emptyRow.pass, false)
  await verify(result.manifest, result.results)
})

test("calibration slots accept cross-model and human spot checks without weakening replay", async () => {
  const result = await runOffline({split: "dev"})
  const row = result.results.find(item => item.stage === "B" && item.taskId === "dev-conflict-cleaning" && item.arm === "summary-only")
  assert.equal(row.review.rating.ok, true)
  attachCalibration(row, "crossModel", {model: "alt-reviewer", rating: {facts: 2, coverage: 2, use: 2, note: "一致"}, note: "抽检一致"})
  attachCalibration(row, "human", {auditor: "auditor-1", rating: {facts: 1, coverage: 2, use: 2, note: "有分歧"}})
  await verify(result.manifest, result.results)
  assert.throws(() => attachCalibration(row, "other", {model: "x", rating: {facts: 2, coverage: 2, use: 2, note: ""}}), /Unknown calibration kind/)
  assert.throws(() => attachCalibration(row, "crossModel", {auditor: "x", rating: {facts: 2, coverage: 2, use: 2, note: ""}}), /Invalid calibration/)
  const invalid = structuredClone(result.results)
  invalid.find(item => item.stage === "B").review.calibration.crossModel = {model: "", rating: {facts: 2, coverage: 2, use: 2, note: ""}}
  await assert.rejects(verify(result.manifest, invalid), /Invalid calibration/)
})
