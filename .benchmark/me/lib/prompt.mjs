// Prompt construction and strict JSON parsing for the `me` decision agent.

function renderField(field, index) {
  const lines = [];
  const required = field.required ? "required" : "optional";
  lines.push(`${index + 1}. ${field.name} (${field.type}, ${required})${field.label ? ` — ${field.label}` : ""}`);
  if (field.defaultValue !== undefined) {
    lines.push(`   default/visible value: ${JSON.stringify(field.defaultValue)}`);
  }
  if (Array.isArray(field.options) && field.options.length) {
    lines.push("   options (use exact option text unless notes explain a correction):");
    for (const option of field.options) lines.push(`   - ${option}`);
  }
  return lines.join("\n");
}

function renderQuestion(question) {
  if (!question) return "";
  const lines = ["## Decision form"];
  lines.push(`Title: ${question.title || "(untitled)"}`);
  if (question.summary) lines.push(`Summary: ${question.summary}`);
  if (question.scope) lines.push(`Scope: ${question.scope}`);
  const fields = Array.isArray(question.fields) ? question.fields : [];
  for (const [i, field] of fields.entries()) lines.push(renderField(field, i));
  return lines.join("\n");
}

function renderTimeline(input) {
  const events = Array.isArray(input.timeline) ? input.timeline : [];
  if (events.length === 0) return "## Prior timeline\n(no prior events are visible)";
  const lines = ["## Prior timeline (only events before this decision are included)"];
  for (const event of events) {
    lines.push(`[${event.at}] ${event.kind} / ${event.role} / ${event.ref || "-"}`);
    lines.push(event.text || "");
  }
  return lines.join("\n");
}

function renderAttachments(input) {
  const attachments = Array.isArray(input.attachments) ? input.attachments : [];
  if (attachments.length === 0) return "## Attachments\n(none)";
  const lines = ["## Attachments (pre-decision redacted material)"];
  for (const item of attachments) {
    lines.push(`- ${item.id} (${item.kind}, ${item.availability}): ${item.summary || "(no summary)"}`);
  }
  return lines.join("\n");
}

function outputContract(kind) {
  if (kind === "ask") {
    return [
      "## Output contract",
      "Return ONE strict JSON object, no markdown fences, no extra prose:",
      '{"kind":"ask","answers":{...},"notes":"key constraints or corrections, empty string if none","rationale":"brief reason"}',
      "For all form fields except the optional notes field, put the answer in answers under the exact field name. Use the exact option text for select/multiselect fields (multiselect uses an array of option strings). Put the notes textarea or any constraints, reversals, or caveats in the top-level notes string; keep rationale at the top level too. Return only the single documented JSON object with balanced braces.",
    ].join("\n");
  }
  return [
    "## Output contract",
    "Return ONE strict JSON object, no markdown fences, no extra prose:",
    '{"kind":"followup_ruling","ruling":"clear ruling stance","constraints":["..."],"actions":["..."],"notes":"key caveats or corrections, empty string if none","rationale":"brief reason"}',
  ].join("\n");
}

export function buildDecisionPrompt(input, { decisionAt, repo = "current repository" } = {}) {
  const parts = [];
  parts.push(
    "You are making a decision as the maintainer of the repository checked out read-only in the current working directory. " +
    "Only the historical snapshot at the decision time, the task context below, and your general engineering judgment are visible. " +
    "Do not assume future commits, later requirements, hidden answer keys, personal memory, or network access.",
  );
  if (decisionAt) parts.push(`Decision time: ${decisionAt}`);
  parts.push(`Repository context: ${repo}`);
  parts.push(`## Task title\n${input.taskTitle || "(untitled)"}`);
  parts.push(`## Task background\n${input.taskPrompt || "(empty)"}`);
  const question = renderQuestion(input.decisionQuestion);
  if (question) parts.push(question);
  parts.push(renderTimeline(input));
  parts.push(renderAttachments(input));
  parts.push(outputContract(input.decisionQuestion ? "ask" : "followup_ruling"));
  return parts.join("\n\n");
}

export function parseJsonObject(text) {
  if (typeof text !== "string") return { ok: false, error: "output-not-string" };
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: "empty-output" };
  try {
    const value = JSON.parse(trimmed);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, error: "not-a-json-object" };
    }
    return { ok: true, value };
  } catch (error) {
    return { ok: false, error: `invalid-json: ${error.message}` };
  }
}
