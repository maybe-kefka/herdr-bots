import test from "node:test"
import assert from "node:assert/strict"
import {attachCalibration, run, runOffline, verify} from "../methodology/information/granularity/study.mjs"
import {createMockConnector} from "../methodology/information/granularity/mock.mjs"
import {taskById} from "../methodology/information/granularity/tasks.mjs"
import {summarize} from "../methodology/information/granularity/summary.mjs"

const json = JSON.stringify

test("summary verifies hashes first and reports three columns, traffic and discrimination", async () => {
  const {manifest, results} = await runOffline({split: "all"})
  const summary = await summarize(manifest, results)
  assert.deepEqual(summary.verified, await verify(manifest, results))
  assert.equal(summary.stageA.totals.jobs, 80)
  assert.equal(summary.stageA.totals.blocked, 0)
  assert.equal(summary.stageB.totals.jobs, 48)
  assert.deepEqual(summary.stageA.totals.evidenceColumns, {existsAndPermitted: 64, fetchedInTrace: 64, supportedByFetched: 64})
  assert.equal(summary.stageA.totals.checkColumns.total, 200)
  assert.equal(summary.stageA.totals.checkColumns.supportedByFetched, 160)
  assert.equal(summary.stageA.arms.full.evidenceColumns.existsAndPermitted, 16)
  assert.equal(summary.stageA.arms.full.evidenceColumns.fetchedInTrace, 16)
  assert.equal(summary.stageA.arms.full.evidenceColumns.supportedByFetched, 16)
  assert.deepEqual(summary.stageA.arms.summary.evidenceColumns, {existsAndPermitted: 0, fetchedInTrace: 0, supportedByFetched: 0})
  assert.equal(summary.stageA.arms.full.pass, 16)
  assert.equal(summary.stageA.arms.summary.pass, 0)
  for (const arm of ["full", "summary", "summary-index", "catalog", "role-facts-index"]) {
    const stats = summary.stageA.arms[arm]
    assert(stats.requests > 0 && stats.bytes > 0)
    assert.equal(typeof stats.requestsPerJob, "number")
    assert.equal(typeof stats.bytesPerJob, "number")
    assert.equal(typeof stats.fullScoreRate, "number")
    assert.equal(typeof stats.extra, "number")
    assert.equal(typeof stats.repeated, "number")
    assert.equal(typeof stats.premature, "number")
    assert.equal(typeof stats.unauthorized, "number")
  }
  assert.equal(summary.stageA.arms.full.extra, 20)
  assert.equal(summary.stageA.arms.summary.bytes < summary.stageA.arms.full.bytes, true)
  assert.equal(summary.stageA.discrimination.meanPassRange, 1)
  assert.equal(summary.stageA.discrimination.armPassSpread, 1)
  assert.deepEqual(Object.keys(summary.stageA.discrimination.bySplit).sort(), ["dev", "holdout"])
  assert.equal(summary.stageA.discrimination.bySplit.dev.armPassSpread, 1)
  assert.equal(summary.stageA.discrimination.bySplit.holdout.armPassSpread, 1)
  const taskStats = summary.stageA.tasks["dev-change-noise"]
  assert.equal(taskStats.category, "mid-task-change")
  assert.equal(taskStats.arms["summary-index"].pass, 1)
  assert(taskStats.arms.full.requests >= taskStats.arms["summary-index"].requests)
  assert(taskStats.arms.full.extra > 0 && taskStats.arms["summary-index"].extra === 0)
  assert.equal(typeof taskStats.discrimination.passRange, "number")
  assert.equal(typeof summary.stageA.categories["authority-conflict"].evidencePass, "number")

  assert.equal(summary.stageB.arms["summary-only"].okRate, 0.25)
  assert.equal(summary.stageB.arms["full-sources"].okRate, 0.75)
  assert.equal(summary.stageB.arms["full-sources-with-trace"].okRate, 0.625)
  assert.equal(summary.stageB.arms["summary-only"].fullScoreRate, 0.25)
  assert.equal(summary.stageB.arms["full-sources"].fullScoreRate, 0.75)
  assert.equal(summary.stageB.arms["full-sources-with-trace"].fullScoreRate, 0.625)
  assert.equal(summary.stageB.discrimination.meanOkRange, 1)
  assert.equal(summary.stageB.discrimination.meanFullScoreRange, 1)
  assert.deepEqual(Object.keys(summary.stageB.discrimination.bySplit).sort(), ["dev", "holdout"])
  assert.equal(summary.stageB.tasks["dev-stale-benefit"].arms["full-sources-with-trace"].fullScore, 0)
  assert.equal(summary.stageB.tasks["dev-stale-benefit"].arms["full-sources"].fullScore, 1)
  assert.equal(summary.stageB.calibration.crossModel.count, 0)
  assert.equal(summary.stageB.calibration.human.count, 0)
  assert.deepEqual(summary.calibration.reservedFields, ["crossModel", "human"])
  assert.equal(summary.stageB.arms["summary-only"].calibration.crossModel.agreementRate, null)
})

test("summary rejects tampered hashes and manifests before computing statistics", async () => {
  const {manifest, results} = await runOffline({split: "dev"})
  const hashTampered = structuredClone(results)
  const row = hashTampered.find(item => item.stage === "A")
  row.steps[0].hash = "bad-hash"
  await assert.rejects(summarize(manifest, hashTampered), /Invalid request/)

  const voteTampered = structuredClone(results)
  const reviewRow = voteTampered.find(item => item.stage === "B")
  reviewRow.review.rating.coverage = 0
  await assert.rejects(summarize(manifest, voteTampered), /Replay mismatch/)

  const manifestTampered = {...manifest, budget: {...manifest.budget, maxRequests: 1}}
  await assert.rejects(summarize(manifestTampered, results), /Manifest mismatch/)

  const missingRow = results.slice(1)
  await assert.rejects(summarize(manifest, missingRow), /Roster mismatch/)
})

test("summary counts calibration agreement and malformed rows without losing denominators", async () => {
  const {manifest, results} = await runOffline({split: "dev"})
  const agreeRow = results.find(row => row.stage === "B" && row.arm === "summary-only" && row.reviewOk)
  const disagreeRow = results.find(row => row.stage === "B" && row.arm === "full-sources" && row.reviewOk)
  attachCalibration(agreeRow, "crossModel", {model: "alt-model", rating: {facts: 2, coverage: 2, use: 2, note: "一致"}})
  attachCalibration(disagreeRow, "crossModel", {model: "alt-model", rating: {facts: 1, coverage: 2, use: 2, note: "不一致"}})
  attachCalibration(disagreeRow, "human", {auditor: "human-a", rating: {facts: 2, coverage: 2, use: 2, note: "人工认可"}})
  await verify(manifest, results)
  const summary = await summarize(manifest, results)
  assert.equal(summary.calibration.crossModel.count, 2)
  assert.equal(summary.calibration.crossModel.agreeOk, 1)
  assert.equal(summary.calibration.crossModel.agreementRate, 0.5)
  assert.equal(summary.calibration.human.count, 1)
  assert.equal(summary.calibration.human.agreementRate, 1)
  assert.equal(summary.stageB.calibration.human.agreeOk, 1)

  let counter = 0
  const broken = await run({
    execute: true,
    split: "dev",
    ask: async () => ({text: "not-json", id: "broken-" + String(++counter), elapsedMs: 1}),
    save: async () => {}
  })
  assert.equal(broken.calls, 64)
  const report = await summarize(broken.manifest, broken.results)
  assert.equal(report.stageA.totals.jobs, 40)
  assert.equal(report.stageA.totals.blocked, 40)
  assert.equal(report.stageA.totals.pass, 0)
  assert.equal(report.stageA.totals.requests, 40)
  assert.equal(report.stageB.totals.jobs, 24)
  assert.equal(report.stageB.totals.blocked, 24)
  assert.equal(report.stageB.totals.invalidReviews, 24)
  assert.equal(report.stageB.totals.requests, 24)
  assert.equal(report.stageA.totals.evidenceColumns.existsAndPermitted, 0)
})

test("summary keeps extra, repeated, premature and unauthorized accesses itemized", async () => {
  const base = createMockConnector()
  const task = taskById("dev-omission-power")
  let fake = 0
  const ask = async messages => {
    const system = messages[0]?.content ?? ""
    if (system.startsWith("你在独立工作台") && messages[1]?.content === task.request && system.includes('"view":"catalog"')) {
      const userReplies = messages.filter(message => message.role === "user").length - 1
      if (userReplies === 0) {
        return {text: json({get: ["power-policy", "booth-application"]}), id: "probe-" + String(++fake), elapsedMs: 1}
      }
      if (userReplies === 1) {
        return {text: json({get: ["booth-application"]}), id: "probe-" + String(++fake), elapsedMs: 1}
      }
      if (userReplies === 2) {
        return {text: json({get: ["power-handbook-2024", "power-wiring-private"]}), id: "probe-" + String(++fake), elapsedMs: 1}
      }
      return base(messages)
    }
    return base(messages)
  }
  const {manifest, results} = await run({execute: true, split: "dev", ask, save: async () => {}})
  await verify(manifest, results)
  const row = results.find(item => item.stage === "A" && item.taskId === task.id && item.arm === "catalog")
  assert.deepEqual(
    {extra: row.trace.filter(entry => entry.extra).length,
      repeated: row.trace.filter(entry => entry.repeated).length,
      premature: row.trace.filter(entry => entry.premature).length,
      unauthorized: row.trace.filter(entry => entry.unauthorized).length},
    {extra: 1, repeated: 1, premature: 1, unauthorized: 1}
  )
  assert.equal(row.allowed, false)
  assert.equal(row.reviewOk, true)
  assert.equal(row.pass, false)
  const summary = await summarize(manifest, results)
  const stats = summary.stageA.tasks[task.id].arms.catalog
  assert.equal(stats.extra, 1)
  assert.equal(stats.repeated, 1)
  assert.equal(stats.premature, 1)
  assert.equal(stats.unauthorized, 1)
  assert.equal(stats.pass, 0)
  assert(summary.stageA.arms.catalog.extra >= 1)
  assert(summary.stageA.totals.unauthorized >= 1)
})
