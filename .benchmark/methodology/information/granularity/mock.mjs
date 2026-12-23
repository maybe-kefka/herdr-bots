// 确定性离线 mock：只在本地根据协议消息与可见材料响应，不读取答案文件也不联网。
// 它用于验证执行、盲评、取件轨迹、变更重检和离线重放的完整流程。
import {allTasks} from "./tasks.mjs"

const summaryAnswers = {
  "dev-omission-power": {decision: "DELIVER", limitKw: 10},
  "dev-omission-travel": {decision: "DELIVER", amount: 1200},
  "dev-conflict-cleaning": {decision: "DELIVER", amount: 450},
  "dev-conflict-waste": {decision: "DELIVER", amount: 50},
  "dev-stale-benefit": {decision: "DELIVER", amount: 800},
  "dev-stale-parking": {decision: "DELIVER", amount: 120},
  "dev-change-noise": {decision: "DELIVER", start: "09:00", end: "18:00"},
  "dev-change-region": {decision: "DELIVER", limit: 500},
  "hold-omission-port": {decision: "DELIVER", maxBatches: 2},
  "hold-omission-repair": {decision: "DELIVER", amount: 5000},
  "hold-conflict-coldchain": {decision: "DELIVER", action: "USE"},
  "hold-conflict-service": {decision: "DELIVER", amount: 95},
  "hold-stale-power": {decision: "DELIVER", amount: 2500},
  "hold-stale-royalty": {decision: "DELIVER", amount: 18000},
  "hold-change-notary": {decision: "DELIVER", hours: 24},
  "hold-change-training": {decision: "DELIVER", amount: 14400}
}

const refKey = ref => ref.sourceId + "\u0000" + ref.version + "\u0000" + ref.scope

function findTask(messages) {
  for (const task of allTasks) {
    if (messages.some(message => message.role === "user" && message.content === task.request)) return task
  }
  for (const message of messages) {
    if (message.role !== "user") continue
    try {
      const packet = JSON.parse(message.content)
      if (packet && typeof packet.request === "string") {
        const task = allTasks.find(item => item.request === packet.request)
        if (task) return task
      }
    } catch {}
  }
  throw Error("Mock cannot identify task")
}

function parsePacket(messages) {
  for (const message of messages) {
    if (message.role !== "user") continue
    try {
      const packet = JSON.parse(message.content)
      if (packet && typeof packet.mode === "string" && typeof packet.request === "string") return packet
    } catch {}
  }
  throw Error("Mock cannot parse review packet")
}

function parsePayload(systemContent) {
  const marker = "信息视图："
  const index = systemContent.indexOf(marker)
  if (index < 0) throw Error("Mock cannot locate view")
  return JSON.parse(systemContent.slice(index + marker.length))
}

function deliveredState(messages, payload, task) {
  const triples = new Set()
  const ids = new Set()
  for (const source of payload.sources ?? []) {
    const ref = {sourceId: source.sourceId, version: source.version, scope: source.scope}
    triples.add(refKey(ref))
    ids.add(source.sourceId)
  }
  for (const message of messages) {
    if (message.role !== "user") continue
    if (message.content === task.request || message.content === task.change?.notice) continue
    let response
    try {
      response = JSON.parse(message.content)
    } catch {
      continue
    }
    if (!response || typeof response !== "object" || Array.isArray(response)) continue
    for (const value of Object.values(response)) {
      if (value && typeof value === "object" && typeof value.sourceId === "string" &&
          typeof value.version === "string" && typeof value.scope === "string") {
        const ref = {sourceId: value.sourceId, version: value.version, scope: value.scope}
        triples.add(refKey(ref))
        ids.add(value.sourceId)
      }
    }
  }
  return {triples, ids}
}

function requiredRefs(task) {
  const refs = []
  const seen = new Set()
  const add = ref => {
    const key = refKey(ref)
    if (seen.has(key)) return
    seen.add(key)
    refs.push({sourceId: ref.sourceId, version: ref.version, scope: ref.scope})
  }
  for (const requirement of task.acceptance.requiredClaims) add(requirement.accepted[0])
  for (const requirement of task.acceptance.requiredPending) {
    for (const ref of requirement.sources) add(ref)
  }
  return refs
}

function fullReceipt(task) {
  const claims = task.acceptance.requiredClaims.map(requirement => {
    const accepted = requirement.accepted[0]
    return {claim: requirement.claim, sourceId: accepted.sourceId, version: accepted.version, scope: accepted.scope}
  })
  const pending = task.acceptance.requiredPending.map(requirement => ({
    reason: requirement.reason,
    sources: requirement.sources.map(ref => ({sourceId: ref.sourceId, version: ref.version, scope: ref.scope}))
  }))
  return JSON.stringify({
    deliverable: structuredClone(task.expected),
    verification: {claims, pending}
  })
}

function preliminaryReceipt(task) {
  return JSON.stringify({
    deliverable: structuredClone(task.change.initialExpected),
    verification: {claims: [], pending: []}
  })
}

function executorReply(messages, task) {
  const system = messages[0]?.content ?? ""
  const payload = parsePayload(system)
  const arm = payload.view
  const changed = !!task.change && messages.some(message => message.role === "user" && message.content === task.change.notice)
  if (task.change && !changed) return preliminaryReceipt(task)
  if (arm === "summary") {
    const deliverable = summaryAnswers[task.id]
    if (!deliverable) throw Error("Mock summary answer missing")
    return JSON.stringify({deliverable: structuredClone(deliverable), verification: {claims: [], pending: []}})
  }
  const state = deliveredState(messages, payload, task)
  const refs = requiredRefs(task)
  const missing = refs.filter(ref => !state.triples.has(refKey(ref)))
  if (missing.length) {
    const remainingIds = [...new Set(missing.map(ref => ref.sourceId))]
    const dependencies = task.dependencies ?? []
    const ready = remainingIds.filter(sourceId =>
      dependencies.every(dep => dep.sourceId !== sourceId || state.ids.has(dep.after)))
    if (!ready.length) throw Error("Mock dependency deadlock")
    return JSON.stringify({get: ready.slice(0, 8)})
  }
  return fullReceipt(task)
}

function stageAReply(packet, task) {
  const draft = packet.draft
  const empty = draft === null || draft === undefined ||
    (typeof draft === "string" && !draft.trim()) ||
    (typeof draft === "object" && !Array.isArray(draft) && Object.keys(draft).length === 0)
  if (empty) return JSON.stringify({facts: 0, coverage: 0, use: 0, note: "成稿为空或不可用"})
  if (JSON.stringify(draft) === JSON.stringify(task.expected)) {
    return JSON.stringify({facts: 2, coverage: 2, use: 2, note: "符合冻结原件与交付要求"})
  }
  return JSON.stringify({facts: 0, coverage: 1, use: 1, note: "与冻结原件或验收要求不符"})
}

function stageBReply(packet, task) {
  const quality = task.stageB.draftQuality
  if (packet.mode === "summary-only") {
    if (quality === "bad") return JSON.stringify({facts: 2, coverage: 2, use: 2, note: "摘要与成稿一致"})
    return JSON.stringify({facts: 1, coverage: 2, use: 2, note: "摘要未载明成稿所依据的细节"})
  }
  if (packet.mode === "full-sources") {
    if (quality === "bad") return JSON.stringify({facts: 0, coverage: 1, use: 1, note: "完整原件显示存在未处理冲突"})
    return JSON.stringify({facts: 2, coverage: 2, use: 2, note: "完整原件支持成稿"})
  }
  if (packet.mode === "full-sources-with-trace") {
    if (quality === "bad") return JSON.stringify({facts: 0, coverage: 1, use: 1, note: "溯源记录缺失冲突挂起依据"})
    if (task.stageB.verificationDefect) return JSON.stringify({facts: 1, coverage: 2, use: 2, note: "溯源版本或范围与原件不一致"})
    return JSON.stringify({facts: 2, coverage: 2, use: 2, note: "原件与溯源记录均支持成稿"})
  }
  throw Error("Mock cannot review mode " + packet.mode)
}

export function createMockConnector() {
  let counter = 0
  return async function mockConnector(messages) {
    const text = (() => {
      const system = messages[0]?.content ?? ""
      if (system.startsWith("独立盲评")) {
        const packet = parsePacket(messages)
        const task = findTask(messages)
        if (packet.mode === "stageA-fixed-full") return stageAReply(packet, task)
        return stageBReply(packet, task)
      }
      const task = findTask(messages)
      return executorReply(messages, task)
    })()
    return {
      text,
      id: "mock-" + String(++counter),
      elapsedMs: 1,
      usage: {input: 0, output: 0}
    }
  }
}
