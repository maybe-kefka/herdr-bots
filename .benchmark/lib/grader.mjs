import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const read = path => readFileSync(path, "utf8");
export const ids = () => readdirSync(join(root, "tasks")).sort();
export const digest = data => createHash("sha256").update(data).digest("hex");
export const limit = 128 * 1024;
const safe = /^[a-z][a-z0-9.-]*$/;

// 题目和提交均为小型平面目录。拒绝链接、设备、目录和超大文件。
function files(dir) {
  if (!lstatSync(dir).isDirectory()) throw Error("Expected a directory");
  const entries = readdirSync(dir).sort();
  if (entries.length > 64) throw Error("Too many files");
  return new Map(entries.map(name => {
    const file = join(dir, name);
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) throw Error("Unsafe entry");
    return [name, readFileSync(file)];
  }));
}

export async function load(id) {
  if (!safe.test(id) || !ids().includes(id)) throw Error("Unknown task: " + id);
  const dir = join(root, "tasks", id);
  const meta = JSON.parse(read(join(dir, "task.json")));
  if (!meta.title || !safe.test(meta.domain) || !/^[\w][\w.-]*$/.test(meta.output) ||
      !Number.isInteger(meta.timeout) || meta.timeout < 1) throw Error("Invalid task: " + id);
  const workspace = join(dir, "workspace");
  const initial = files(workspace);
  const instruction = read(join(dir, "instruction.md"));
  const verifier = join(dir, "verify.mjs");
  const data = join(dir, "cases.json");
  const cases = lstatSync(data, {throwIfNoEntry:false}) ? JSON.parse(read(data)) : undefined;
  const hash = digest(JSON.stringify([meta, instruction, [...initial], read(verifier), cases]));
  const verify = (await import(pathToFileURL(verifier))).default;
  return { ...meta, id, dir, workspace, initial, instruction, hash, verify, cases, reply: ["answer.json","reply.txt"].includes(meta.output) };
}

export async function suite(name) {
  if (!safe.test(name)) throw Error("Invalid suite");
  const path = join(root, "suites", name + ".json");
  if (name === "all") return Promise.all(ids().map(load));
  if (name === "public") {
    const sets = await Promise.all(["exercism","bbh","ifeval","terminal-bench"].map(suite));
    return sets.flat();
  }
  const selected = lstatSync(path, { throwIfNoEntry: false })
    ? JSON.parse(read(path)) : (await Promise.all(ids().map(load))).filter(t => t.domain === name).map(t => t.id);
  if (!Array.isArray(selected) || !selected.length || new Set(selected).size !== selected.length)
    throw Error("Unknown or invalid suite: " + name);
  return Promise.all(selected.map(load));
}

// 评测代码仅在独立进程中运行。沙箱只读挂载 Node 和系统库，不挂载宿主工作区或判卷答案。
const engine = realpathSync(process.execPath);
const sandbox = ["--unshare-all", "--die-with-parent", "--new-session", "--clearenv",
  "--ro-bind", engine, "/node", ...["/lib", "/lib64", "/usr/lib", "/usr/lib64"].flatMap(
    p => ["--ro-bind-try", p, p]), "--proc", "/proc", "--dev", "/dev", "--dir", "/work", "--chdir", "/work",
  "/node", "--max-old-space-size=96", "--no-addons", "--input-type=module", "-e"];
const exercise = `
  import {readFileSync} from 'node:fs';
  const {code, name, inputs} = JSON.parse(readFileSync(0, 'utf8'));
  const module = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  const output = [];
  for (const args of inputs) {
    const value = await module[name](...args);
    output.push({value, args});
  }
  process.stdout.write(JSON.stringify(output));
`;
function evaluate(code, name, inputs) {
  return spawnSync("bwrap", [...sandbox, exercise], {
    input: JSON.stringify({ code, name, inputs }), encoding: "utf8",
    timeout: 3000, killSignal: "SIGKILL", maxBuffer: limit, env: { PATH: "/usr/bin:/bin" },
  });
}

let tested = false;
export function preflight(tasks) {
  if (tested || !tasks.some(t => t.output.endsWith(".mjs"))) return;
  const result = evaluate("export const ping = () => 1", "ping", [[]]);
  if (result.status !== 0 || JSON.parse(result.stdout)[0].value !== 1)
    throw Error("Engineering checks need Linux with bubblewrap (bwrap) and user namespaces. No host fallback.");
  tested = true;
}

export function grade(task, directory) {
  const checks = [];
  let review;
  const check = (label, pass) => checks.push({ label, pass: !!pass });
  const equal = (label, actual, expected) => check(label, isDeepStrictEqual(actual, expected));
  const finish = () => ({ pass: checks.length > 0 && checks.every(c => c.pass), checks, review });
  let submitted;
  try { submitted = files(directory); }
  catch { check("提交必须仅含常规小文件", false); return finish(); }
  const other = m => new Map([...m].filter(([k]) => k !== task.output));
  equal("保留输入与范围外文件", other(submitted), other(task.initial));
  const buf = submitted.get(task.output);
  check("提交 " + task.output, buf?.length);
  if (!buf) return finish();
  const text = buf.toString("utf8");
  let json;
  if (task.output.endsWith(".json")) {
    try { json = JSON.parse(text); }
    catch { check("有效 JSON", false); return finish(); }
  }
  function findings(expected) {
    const actual = Array.isArray(json) ? json : [];
    let hits = 0;
    for (const [issue, line] of Object.entries(expected)) {
      const found = actual.some(v => v?.issue === issue && v.line === line);
      check("定位 " + issue, found);
      if (found) hits++;
    }
    review = { hits, expected: Object.keys(expected).length, reported: actual.length };
    check("无误报或重复报告", Array.isArray(json) && hits === actual.length);
  }
  function probe(name, cases) {
    preflight([task]);
    const res = evaluate(text, name, cases.map(c => c[1]));
    let output;
    try { output = JSON.parse(res.stdout); } catch {}
    check("沙箱内执行完成", res.status === 0 && Array.isArray(output) && output.length === cases.length);
    cases.forEach(([label, args, value], i) => equal(label, output?.[i], { value, args }));
  }
  const count = checks.length;
  task.verify({ text, json, check, equal, findings, probe, cases:task.cases, input: key => task.initial.get(key).toString("utf8") });
  if (checks.length === count) throw Error("Verifier did not check the submission: " + task.id);
  return finish();
}

export function selfCheck(task) {
  const scratch = mkdtempSync(join(tmpdir(), "hb-grade-"));
  try {
    for (const [kind, wanted] of [["workspace", false], ["solution", true], ["negative", false]]) {
      const dir = join(scratch, kind);
      cpSync(task.workspace, dir, { recursive: true });
      if (kind !== "workspace") cpSync(join(task.dir, kind), dir, { recursive: true });
      const result = grade(task, dir);
      if (result.pass !== wanted || !result.checks[0].pass)
        throw Error(task.id + "/" + kind + ": " + JSON.stringify(result.checks));
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}
