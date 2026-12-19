// 只读重放项目约定。每人同时持有一批，下次领取时优先接自己的最早退件。
import { readFileSync } from "node:fs";

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function ids(values, allowEmpty = false) {
  requireValid(Array.isArray(values) && (allowEmpty || values.length) &&
    values.every(id => typeof id === "string" && id.trim() === id && id) &&
    new Set(values).size === values.length, "expected distinct, nonblank IDs");
  return values;
}

function fields(event, expected) {
  const keys = Object.keys(event);
  requireValid(keys.length === expected.length && expected.every(key => keys.includes(key)),
    `expected fields ${expected.join(", ")}`);
}

function replay({ workers, units, events }) {
  const idle = new Set(ids(workers));
  const fresh = new Set(ids(units));
  const held = new Map();
  const returned = [];
  const nextFor = worker => returned.find(batch => batch.to === worker);
  requireValid(Array.isArray(events), "expected events array");
  for (const [index, event] of events.entries()) {
    try {
      if (Object.hasOwn(event, "send")) {
        const { send, items } = event;
        fields(event, ["send", "items"]);
        requireValid(idle.has(send), "expected an idle worker");
        ids(items);
        const next = nextFor(send);
        if (next) {
          requireValid(items.length === next.rest.length && items.every(id => next.rest.includes(id)),
            `send returned batch ${JSON.stringify(next.rest)} to ${next.to} first`);
          returned.splice(returned.indexOf(next), 1);
        } else {
          requireValid(items.every(id => fresh.has(id)), "unknown or previously assigned unit");
          for (const id of items) fresh.delete(id);
        }
        held.set(send, items);
        idle.delete(send);
      } else {
        const { finish, done, rest = [], to } = event;
        const batch = held.get(finish);
        const partial = Object.hasOwn(event, "rest");
        fields(event, partial ? ["finish", "done", "rest", "to"] : ["finish", "done"]);
        requireValid(batch, "expected current owner");
        const all = ids([...ids(done, true), ...ids(rest, !partial)]);
        requireValid(batch.length === all.length && all.every(id => batch.includes(id)), "done and rest must cover exactly the held batch");
        if (rest.length) {
          requireValid(to !== finish && workers.includes(to), "expected a different known recipient");
          returned.push({ to, rest });
        }
        held.delete(finish);
        idle.add(finish);
      }
    } catch (error) {
      throw new Error(`event ${index + 1}: ${error.message}`);
    }
  }
  const closed = !fresh.size && !held.size && !returned.length;
  const priorities = [...idle].map(nextFor).filter(Boolean);
  return { closed, priorities, idle: [...idle], held: [...held], returned, fresh: [...fresh] };
}

try {
  const [file, mode = "check", ...extra] = process.argv.slice(2);
  requireValid(file && !extra.length && ["check", "status"].includes(mode), "usage: node check.mjs FILE [status|check]");
  const state = replay(JSON.parse(readFileSync(file, "utf8")));
  console.log(JSON.stringify(state));
  if (mode === "check") requireValid(state.closed, "incomplete handoff");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
