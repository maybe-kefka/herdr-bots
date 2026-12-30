// Parse Pi `--mode json --print` event stream without retaining raw events.
export function parsePiOutput(raw) {
  const usage = {};
  let answer;
  let tools = 0;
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
    if (event.type === "tool_execution_start") tools++;
    const msg = event.message;
    if (event.type !== "message_end" || msg?.role !== "assistant") continue;
    if (["error", "aborted"].includes(msg.stopReason)) {
      return { status: "error", usage, tools, observedModel: msg.model, reason: msg.stopReason };
    }
    if (msg.stopReason === "toolUse") continue;
    reason = msg.stopReason;
    observedModel = msg.model;
    answer = Array.isArray(msg.content)
      ? msg.content.filter(item => item?.type === "text").map(item => item.text).join("")
      : "";
    for (const key of ["input", "output", "cacheRead", "cacheWrite", "reasoning", "totalTokens"]) {
      const value = msg.usage?.[key];
      if (Number.isFinite(value)) usage[key] = (usage[key] ?? 0) + value;
    }
    const cost = msg.usage?.cost?.total;
    if (Number.isFinite(cost)) usage.reportedCost = (usage.reportedCost ?? 0) + cost;
  }
  if (answer === undefined || (reason && reason !== "stop")) {
    return { status: "error", usage, tools, observedModel, reason: reason ?? "missing-answer" };
  }
  if (answer.trim() === "(The model asked for a tool this session doesn't have.)") {
    return { status: "tool-unavailable", usage, tools, observedModel, answer };
  }
  return { status: "completed", answer, usage, tools, observedModel, reason };
}
