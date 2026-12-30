// Parse Pi `--mode json --print` event stream without retaining raw events.
export function safeName(value) {
  return typeof value === "string" && /^[\w.-]{1,128}$/.test(value) ? value : null;
}

export function parsePiOutput(raw) {
  const usage = {};
  const toolCalls = [];
  const pending = new Map();
  let answer;
  let observedModel;
  let reason;
  for (const line of String(raw ?? "").trim().split("\n")) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (!event) continue;
    if (event.type === "tool_execution_start" || event.type === "tool_execution_end") {
      // Parallel calls can finish out of order. Keep only the name and outcome.
      const name = safeName(event.toolName) ?? "unknown";
      const key = event.toolCallId ?? name;
      const queue = pending.get(key) ?? [];
      if (event.type === "tool_execution_start") {
        const call = { name };
        toolCalls.push(call);
        queue.push(call);
        pending.set(key, queue);
      } else {
        const call = queue.shift() ?? { name };
        if (!pending.has(key)) toolCalls.push(call);
        if (typeof event.isError === "boolean") call.ok = !event.isError;
        if (!queue.length) pending.delete(key);
      }
      continue;
    }
    const msg = event.message;
    if (event.type !== "message_end" || msg?.role !== "assistant") continue;
    for (const key of ["input", "output", "cacheRead", "cacheWrite", "reasoning", "totalTokens"]) {
      const value = msg.usage?.[key];
      if (Number.isFinite(value)) usage[key] = (usage[key] ?? 0) + value;
    }
    const cost = msg.usage?.cost?.total;
    if (Number.isFinite(cost)) usage.reportedCost = (usage.reportedCost ?? 0) + cost;
    observedModel = msg.model;
    reason = msg.stopReason;
    if (reason === "toolUse") continue;
    answer = Array.isArray(msg.content)
      ? msg.content.filter(item => item?.type === "text").map(item => item.text).join("")
      : "";
  }
  const result = { usage, tools: toolCalls.length, toolCalls, observedModel };
  if (answer === undefined || (reason && reason !== "stop")) {
    return { ...result, status: "error", reason: reason ?? "missing-answer" };
  }
  if (answer.trim() === "(The model asked for a tool this session doesn't have.)") {
    return { ...result, status: "tool-unavailable", answer };
  }
  return { ...result, status: "completed", answer, reason };
}
