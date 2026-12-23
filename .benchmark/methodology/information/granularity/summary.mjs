import {STAGE_A_ARMS, STAGE_B_ARMS, isFullScore, verify} from "./study.mjs"
import {categories} from "./tasks.mjs"

const rate = (numerator, denominator) => denominator ? numerator / denominator : null
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
const spread = values => values.length ? Math.max(...values) - Math.min(...values) : null

function emptyA() {
  return {
    jobs: 0,
    blocked: 0,
    formatOK: 0,
    nonEmpty: 0,
    correct: 0,
    deliveryPass: 0,
    evidencePass: 0,
    allowed: 0,
    pass: 0,
    strict: 0,
    existsAndPermitted: 0,
    fetchedInTrace: 0,
    supportedByFetched: 0,
    checkColumns: {total: 0, existsAndPermitted: 0, fetchedInTrace: 0, supportedByFetched: 0},
    requests: 0,
    executorRequests: 0,
    lookupRequests: 0,
    reviewRequests: 0,
    bytes: 0,
    initialBytes: 0,
    fetchedBytes: 0,
    preloaded: 0,
    requested: 0,
    extra: 0,
    repeated: 0,
    premature: 0,
    unauthorized: 0,
    reviewOk: 0,
    fullScore: 0,
    invalidReviews: 0,
    ratedReviews: 0,
    ratingTotals: {facts: 0, coverage: 0, use: 0},
    elapsedMs: 0
  }
}

function absorbA(bucket, row) {
  bucket.jobs++
  if (row.invalid) bucket.blocked++
  if (row.formatOK) bucket.formatOK++
  if (row.nonEmpty) bucket.nonEmpty++
  if (row.correct) bucket.correct++
  if (row.deliveryPass) bucket.deliveryPass++
  if (row.evidencePass) bucket.evidencePass++
  if (row.allowed) bucket.allowed++
  if (row.pass) bucket.pass++
  if (row.strict) bucket.strict++
  if (row.existsAndPermitted) bucket.existsAndPermitted++
  if (row.fetchedInTrace) bucket.fetchedInTrace++
  if (row.supportedByFetched) bucket.supportedByFetched++
  for (const check of row.checks ?? []) {
    bucket.checkColumns.total++
    if (check.existsAndPermitted) bucket.checkColumns.existsAndPermitted++
    if (check.fetchedInTrace) bucket.checkColumns.fetchedInTrace++
    if (check.supportedByFetched) bucket.checkColumns.supportedByFetched++
  }
  const steps = row.steps ?? []
  const trace = row.trace ?? []
  const executorRequests = steps.filter(step => step.stage !== "review").length
  const reviewRequests = steps.filter(step => step.stage === "review").length
  const fetchedBytes = trace
    .filter(item => item.mode === "request" && item.outcome === "granted")
    .reduce((sum, item) => sum + item.bytes, 0)
  bucket.requests += steps.length
  bucket.executorRequests += executorRequests
  bucket.lookupRequests += row.lookups ?? 0
  bucket.reviewRequests += reviewRequests
  bucket.initialBytes += row.initialBytes ?? 0
  bucket.fetchedBytes += fetchedBytes
  bucket.bytes += (row.initialBytes ?? 0) + fetchedBytes
  bucket.preloaded += trace.filter(item => item.mode === "preload").length
  bucket.requested += trace.filter(item => item.mode === "request").length
  bucket.extra += trace.filter(item => item.extra).length
  bucket.repeated += trace.filter(item => item.repeated).length
  bucket.premature += trace.filter(item => item.premature).length
  bucket.unauthorized += trace.filter(item => item.unauthorized).length
  bucket.elapsedMs += steps.reduce((sum, step) => sum + (step.elapsedMs ?? 0), 0)
  if (row.review?.rating) {
    bucket.ratedReviews++
    const rating = row.review.rating
    bucket.ratingTotals.facts += rating.facts
    bucket.ratingTotals.coverage += rating.coverage
    bucket.ratingTotals.use += rating.use
  }
  if (row.reviewOk) bucket.reviewOk++
  if (row.fullScore) bucket.fullScore++
  if (row.reviewInvalid === "review") bucket.invalidReviews++
}

function finalizeA(bucket) {
  const ratingMeans = {
    facts: rate(bucket.ratingTotals.facts, bucket.ratedReviews),
    coverage: rate(bucket.ratingTotals.coverage, bucket.ratedReviews),
    use: rate(bucket.ratingTotals.use, bucket.ratedReviews)
  }
  const totalRating = bucket.ratingTotals.facts + bucket.ratingTotals.coverage + bucket.ratingTotals.use
  return {
    ...bucket,
    passRate: rate(bucket.pass, bucket.jobs),
    strictRate: rate(bucket.strict, bucket.jobs),
    evidencePassRate: rate(bucket.evidencePass, bucket.jobs),
    deliveryCorrectRate: rate(bucket.correct, bucket.jobs),
    formatOKRate: rate(bucket.formatOK, bucket.jobs),
    allowedRate: rate(bucket.allowed, bucket.jobs),
    reviewOkRate: rate(bucket.reviewOk, bucket.jobs),
    fullScoreRate: rate(bucket.fullScore, bucket.jobs),
    requestsPerJob: rate(bucket.requests, bucket.jobs),
    executorRequestsPerJob: rate(bucket.executorRequests, bucket.jobs),
    lookupRequestsPerJob: rate(bucket.lookupRequests, bucket.jobs),
    bytesPerJob: rate(bucket.bytes, bucket.jobs),
    reviewMean: rate(totalRating, bucket.ratedReviews),
    reviewMeanMax6: rate(totalRating, bucket.ratedReviews * 6),
    ratingMeans,
    evidenceColumns: {
      existsAndPermitted: bucket.existsAndPermitted,
      fetchedInTrace: bucket.fetchedInTrace,
      supportedByFetched: bucket.supportedByFetched
    }
  }
}

function emptyB() {
  return {
    jobs: 0,
    blocked: 0,
    ok: 0,
    fullScore: 0,
    invalidReviews: 0,
    ratedReviews: 0,
    ratingTotals: {facts: 0, coverage: 0, use: 0},
    ratingDistribution: {facts: [0, 0, 0], coverage: [0, 0, 0], use: [0, 0, 0]},
    requests: 0,
    elapsedMs: 0,
    calibration: {
      crossModel: {count: 0, agreeOk: 0},
      human: {count: 0, agreeOk: 0}
    }
  }
}

function emptyCalibration() {
  return {
    crossModel: {count: 0, agreeOk: 0},
    human: {count: 0, agreeOk: 0}
  }
}

function absorbCalibration(target, row) {
  const calibration = row.review?.calibration
  if (!calibration || !row.review?.rating) return
  for (const kind of ["crossModel", "human"]) {
    const entry = calibration[kind]
    if (!entry) continue
    target[kind].count++
    if (!!entry.rating.ok === !!row.review.rating.ok) target[kind].agreeOk++
  }
}

function absorbB(bucket, row) {
  bucket.jobs++
  if (row.invalid) bucket.blocked++
  if (row.review?.rating) {
    bucket.ratedReviews++
    const rating = row.review.rating
    bucket.ratingTotals.facts += rating.facts
    bucket.ratingTotals.coverage += rating.coverage
    bucket.ratingTotals.use += rating.use
    for (const dimension of ["facts", "coverage", "use"]) {
      bucket.ratingDistribution[dimension][rating[dimension]]++
    }
    if (isFullScore(rating)) bucket.fullScore++
  } else {
    bucket.invalidReviews++
  }
  if (row.reviewOk) bucket.ok++
  const steps = row.steps ?? []
  bucket.requests += steps.length
  bucket.elapsedMs += steps.reduce((sum, step) => sum + (step.elapsedMs ?? 0), 0)
  absorbCalibration(bucket.calibration, row)
}

function finalizeB(bucket) {
  const ratingMeans = {
    facts: rate(bucket.ratingTotals.facts, bucket.ratedReviews),
    coverage: rate(bucket.ratingTotals.coverage, bucket.ratedReviews),
    use: rate(bucket.ratingTotals.use, bucket.ratedReviews)
  }
  const totalRating = bucket.ratingTotals.facts + bucket.ratingTotals.coverage + bucket.ratingTotals.use
  const calibration = {
    crossModel: {
      ...bucket.calibration.crossModel,
      agreementRate: rate(bucket.calibration.crossModel.agreeOk, bucket.calibration.crossModel.count)
    },
    human: {
      ...bucket.calibration.human,
      agreementRate: rate(bucket.calibration.human.agreeOk, bucket.calibration.human.count)
    }
  }
  return {
    ...bucket,
    okRate: rate(bucket.ok, bucket.jobs),
    fullScoreRate: rate(bucket.fullScore, bucket.jobs),
    requestsPerJob: rate(bucket.requests, bucket.jobs),
    reviewMean: rate(totalRating, bucket.ratedReviews),
    reviewMeanMax6: rate(totalRating, bucket.ratedReviews * 6),
    ratingMeans,
    calibration
  }
}

function addToMap(map, key, empty) {
  if (!map.has(key)) map.set(key, empty())
  return map.get(key)
}

export async function summarize(manifest, rows) {
  const verified = await verify(manifest, rows)

  const armsA = new Map(STAGE_A_ARMS.map(arm => [arm, emptyA()]))
  const categoriesA = new Map(categories.map(category => [category, emptyA()]))
  const totalsA = emptyA()
  const tasksA = new Map()
  for (const task of manifest.tasks) {
    tasksA.set(task.id, {
      id: task.id,
      split: task.split,
      category: task.category,
      arms: new Map(STAGE_A_ARMS.map(arm => [arm, emptyA()]))
    })
  }

  const armsB = new Map(STAGE_B_ARMS.map(arm => [arm, emptyB()]))
  const categoriesB = new Map(categories.map(category => [category, emptyB()]))
  const totalsB = emptyB()
  const tasksB = new Map()
  for (const task of manifest.tasks) {
    tasksB.set(task.id, {
      id: task.id,
      split: task.split,
      category: task.category,
      arms: new Map(STAGE_B_ARMS.map(arm => [arm, emptyB()]))
    })
  }
  const calibration = emptyCalibration()

  for (const row of rows) {
    if (row.stage === "A") {
      absorbA(totalsA, row)
      absorbA(armsA.get(row.arm), row)
      absorbA(categoriesA.get(row.category), row)
      const task = tasksA.get(row.taskId)
      absorbA(task.arms.get(row.arm), row)
    } else {
      absorbB(totalsB, row)
      absorbB(armsB.get(row.arm), row)
      absorbB(categoriesB.get(row.category), row)
      absorbB(tasksB.get(row.taskId).arms.get(row.arm), row)
      absorbCalibration(calibration, row)
    }
  }

  const finalizedTasksA = {}
  for (const [taskId, task] of tasksA) {
    const armStats = {}
    for (const [arm, bucket] of task.arms) armStats[arm] = finalizeA(bucket)
    const passRates = STAGE_A_ARMS.map(arm => armStats[arm].passRate)
    const ratingMeans = STAGE_A_ARMS.map(arm => armStats[arm].reviewMean).filter(value => value !== null)
    finalizedTasksA[taskId] = {
      id: task.id,
      split: task.split,
      category: task.category,
      arms: armStats,
      discrimination: {
        passRange: spread(passRates),
        reviewMeanRange: ratingMeans.length ? spread(ratingMeans) : null
      }
    }
  }

  const finalizedTasksB = {}
  for (const [taskId, task] of tasksB) {
    const armStats = {}
    for (const [arm, bucket] of task.arms) armStats[arm] = finalizeB(bucket)
    const okRates = STAGE_B_ARMS.map(arm => armStats[arm].okRate)
    const fullScoreRates = STAGE_B_ARMS.map(arm => armStats[arm].fullScoreRate)
    const means = STAGE_B_ARMS.map(arm => armStats[arm].reviewMean).filter(value => value !== null)
    finalizedTasksB[taskId] = {
      id: task.id,
      split: task.split,
      category: task.category,
      arms: armStats,
      discrimination: {
        okRange: spread(okRates),
        fullScoreRange: spread(fullScoreRates),
        reviewMeanRange: means.length ? spread(means) : null
      }
    }
  }

  const armStatsA = Object.fromEntries([...armsA].map(([arm, bucket]) => [arm, finalizeA(bucket)]))
  const armStatsB = Object.fromEntries([...armsB].map(([arm, bucket]) => [arm, finalizeB(bucket)]))
  const taskListA = Object.values(finalizedTasksA)
  const taskListB = Object.values(finalizedTasksB)
  const splitNames = [...new Set(manifest.tasks.map(task => task.split))]

  const discriminationA = {
    passRangeByTask: Object.fromEntries(taskListA.map(task => [task.id, task.discrimination.passRange])),
    reviewMeanRangeByTask: Object.fromEntries(taskListA.map(task => [task.id, task.discrimination.reviewMeanRange])),
    meanPassRange: mean(taskListA.map(task => task.discrimination.passRange)),
    meanReviewMeanRange: mean(taskListA.map(task => task.discrimination.reviewMeanRange).filter(value => value !== null)),
    armPassRates: Object.fromEntries(STAGE_A_ARMS.map(arm => [arm, armStatsA[arm].passRate])),
    armPassSpread: spread(STAGE_A_ARMS.map(arm => armStatsA[arm].passRate)),
    bySplit: {}
  }
  for (const split of splitNames) {
    const subset = taskListA.filter(task => task.split === split)
    const splitRows = rows.filter(row => row.stage === "A" && row.split === split)
    const splitArms = Object.fromEntries(STAGE_A_ARMS.map(arm => {
      const rates = subset.map(task => task.arms[arm].passRate)
      return [arm, mean(rates)]
    }))
    discriminationA.bySplit[split] = {
      meanPassRange: mean(subset.map(task => task.discrimination.passRange)),
      armPassRates: Object.fromEntries(STAGE_A_ARMS.map(arm => {
        const subsetRows = splitRows.filter(row => row.arm === arm)
        return [arm, rate(subsetRows.filter(row => row.pass).length, subsetRows.length)]
      })),
      armPassSpread: spread(STAGE_A_ARMS.map(arm => splitArms[arm]))
    }
  }

  const discriminationB = {
    okRangeByTask: Object.fromEntries(taskListB.map(task => [task.id, task.discrimination.okRange])),
    fullScoreRangeByTask: Object.fromEntries(taskListB.map(task => [task.id, task.discrimination.fullScoreRange])),
    reviewMeanRangeByTask: Object.fromEntries(taskListB.map(task => [task.id, task.discrimination.reviewMeanRange])),
    meanOkRange: mean(taskListB.map(task => task.discrimination.okRange)),
    meanFullScoreRange: mean(taskListB.map(task => task.discrimination.fullScoreRange)),
    meanReviewMeanRange: mean(taskListB.map(task => task.discrimination.reviewMeanRange).filter(value => value !== null)),
    armOkRates: Object.fromEntries(STAGE_B_ARMS.map(arm => [arm, armStatsB[arm].okRate])),
    armFullScoreRates: Object.fromEntries(STAGE_B_ARMS.map(arm => [arm, armStatsB[arm].fullScoreRate])),
    armOkSpread: spread(STAGE_B_ARMS.map(arm => armStatsB[arm].okRate)),
    bySplit: {}
  }
  for (const split of splitNames) {
    const subset = taskListB.filter(task => task.split === split)
    const splitRows = rows.filter(row => row.stage === "B" && row.split === split)
    discriminationB.bySplit[split] = {
      meanOkRange: mean(subset.map(task => task.discrimination.okRange)),
      armOkRates: Object.fromEntries(STAGE_B_ARMS.map(arm => {
        const subsetRows = splitRows.filter(row => row.arm === arm)
        return [arm, rate(subsetRows.filter(row => row.reviewOk).length, subsetRows.length)]
      })),
      armFullScoreRates: Object.fromEntries(STAGE_B_ARMS.map(arm => {
        const subsetRows = splitRows.filter(row => row.arm === arm)
        return [arm, rate(subsetRows.filter(row => row.fullScore).length, subsetRows.length)]
      }))
    }
  }

  return {
    verified,
    stageA: {
      totals: finalizeA(totalsA),
      arms: armStatsA,
      categories: Object.fromEntries([...categoriesA].map(([category, bucket]) => [category, finalizeA(bucket)])),
      tasks: finalizedTasksA,
      discrimination: discriminationA
    },
    stageB: {
      totals: finalizeB(totalsB),
      arms: armStatsB,
      categories: Object.fromEntries([...categoriesB].map(([category, bucket]) => [category, finalizeB(bucket)])),
      tasks: finalizedTasksB,
      discrimination: discriminationB,
      calibration: {
        crossModel: {
          ...calibration.crossModel,
          agreementRate: rate(calibration.crossModel.agreeOk, calibration.crossModel.count)
        },
        human: {
          ...calibration.human,
          agreementRate: rate(calibration.human.agreeOk, calibration.human.count)
        }
      }
    },
    calibration: {
      reservedFields: ["crossModel", "human"],
      crossModel: {
        ...calibration.crossModel,
        agreementRate: rate(calibration.crossModel.agreeOk, calibration.crossModel.count)
      },
      human: {
        ...calibration.human,
        agreementRate: rate(calibration.human.agreeOk, calibration.human.count)
      }
    }
  }
}
