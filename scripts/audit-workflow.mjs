// Read the block-style jobs and run steps used by this repository as data.
// Keep YAML directives outside run blocks separate from shell commands.
function blocks(lines) {
  if (!lines.length) return [];
  const indent = lines[0].indent;
  const list = lines[0].text.startsWith("- ");
  const groups = [];
  for (const line of lines) {
    if (line.indent === indent && line.text.startsWith("- ") === list) groups.push([]);
    groups.at(-1).push(line);
  }
  return groups;
}

function unquote(text) {
  return text.trim().replace(/^(['"])(.*)\1$/, "$2");
}

function fields(lines) {
  const result = new Map();
  for (const [head, ...body] of blocks(lines)) {
    const match = /^([\w-]+):\s*(.*)$/.exec(head.text);
    if (!match) continue;
    const [, key, raw] = match;
    const value = /^[|>][-+]?$/.test(raw) ? body.map(line => line.text).join("\n") : unquote(raw);
    result.set(key, { value, body, line: head.line });
  }
  return result;
}

function conditions(fields) {
  const guards = [];
  for (const key of ["if", "continue-on-error"]) {
    const raw = fields.get(key)?.value;
    if (!raw) continue;
    const value = raw.replace(/^\$\{\{(.*)\}\}$/s, "$1").trim();
    if (key === "if" ? /^(?:true|success\(\)|always\(\))$/i.test(value) : /^false$/i.test(value)) continue;
    guards.push(`${key}:${value}`);
  }
  return guards;
}

const npm = /^npm\s+(?:run\s+)?(lint|typecheck|build|test|audit:diff|check:bundle|check:diff-coverage)(?=\s|$)/;

function* commands(run, step) {
  const shell = run.value.split("\n");
  let conditional = false;
  for (const command of shell) {
    if (/^(?:exit|return|set\s+\+e)\b/.test(command)) break;
    if (/^if\b/.test(command)) conditional = true;
    if (/^fi\b/.test(command)) conditional = false;
    if (conditional || /[|;&]|\s(?:--help|-h|--version)(?:\s|$)/.test(command)) continue;
    const normalized = command.replace(/\s+/g, " ");
    const match = npm.exec(normalized);
    const key = match?.[1];
    if (key === "audit:diff") {
      // The real workflow chooses the remote PR base before invoking the audit.
      const ref = fields(step.get("env")?.body ?? []).get("BASE_REF")?.value;
      const base = shell.filter(line => /^(?:if .*BASE_REF|base=)/.test(line));
      yield { key, args: [ref, ...base, normalized].join("\n") };
    } else if (key) yield { key, args: normalized.slice(match[0].length) };
    if (normalized.startsWith("node --test ")) yield { key: "node --test", args: normalized };
    if (/^changes=\$\(git status .*skills\/herdr-bots\//.test(command)
      && shell.includes('if [ -n "$changes" ]; then') && shell.includes("exit 1")) yield { key: "distribution" };
  }
}

function* workflow(lines) {
  const rows = lines.map((raw, i) => ({
    text: raw.replace(/(?:^|\s)#.*/, "").trim(), indent: raw.search(/\S/), line: i + 1,
  })).filter(row => row.text);
  const root = fields(rows);
  let required = false;
  for (const [, ...body] of blocks(root.get("jobs")?.body ?? [])) {
    const job = fields(body);
    for (const [head, ...tail] of blocks(job.get("steps")?.body ?? [])) {
      const step = fields([{ ...head, indent: head.indent + 2, text: head.text.slice(2) }, ...tail]);
      const run = step.get("run");
      if (!run) continue;
      const guards = [...conditions(job), ...conditions(step)];
      const shell = step.get("shell")?.value;
      if (shell && shell !== "bash") guards.push(`shell:${shell}`);
      for (const command of commands(run, step)) {
        required = true;
        yield { ...command, guards, line: run.line };
      }
    }
  }
  if (!required) return;
  const on = root.get("on");
  const pr = on && fields(on.body).get("pull_request");
  if (pr || on?.value.split(/[\s,[\]]+/).some(event => unquote(event) === "pull_request")) {
    const guards = pr?.body.map(row => row.text) ?? [];
    if (pr?.value && !/^\{\s*\}$/.test(pr.value)) guards.push(pr.value);
    yield { key: "pull_request", line: pr?.line ?? on.line, guards };
  }
}

export function relaxedWorkflow(file, before, after) {
  const current = [...workflow(after)];
  const violations = [];
  for (const gate of workflow(before)) {
    const index = current.findIndex(next => next.key === gate.key && next.args === gate.args
      && next.guards.every(guard => gate.guards.includes(guard)));
    if (index >= 0) current.splice(index, 1);
    else violations.push({ file, line: gate.line, rule: `relaxed CI ${gate.key}` });
  }
  return violations;
}
