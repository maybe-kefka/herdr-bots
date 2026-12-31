import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import type { TestContext } from "node:test";
import type { ConfirmOptions, SelectOptions, TextOptions } from "@clack/prompts";
import { createBotsProgram } from "@herdr-bots/cli";

export const interrupt = Symbol("interrupt");
type Answer = string | boolean | typeof interrupt;
let answers: Answer[] = [];

// Only replace terminal prompts. The command still builds and validates each option and candidate.
export function scriptedConfig(t: TestContext, home: string) {
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@clack/prompts") return { shortCircuit: true, url: import.meta.url };
      return next(specifier, context);
    },
  });
  t.after(() => hook.deregister());
  for (const stream of [process.stdin, process.stdout]) {
    const previous = Object.getOwnPropertyDescriptor(stream, "isTTY");
    Object.defineProperty(stream, "isTTY", { configurable: true, value: true });
    t.after(() => {
      if (previous) Object.defineProperty(stream, "isTTY", previous);
      else Reflect.deleteProperty(stream, "isTTY");
    });
  }
  const output: string[] = [];
  t.mock.method(console, "log", (line: string) => output.push(line));
  return async (args: string[], ...script: Answer[]) => {
    answers = script;
    output.length = 0;
    await createBotsProgram().parseAsync(["config", "--home", home, ...args], { from: "user" });
    assert.deepEqual(answers, [], "unused prompt answers");
    return output.join("\n");
  };
}

export function isCancel(value: unknown) { return value === interrupt; }
export function intro(message: string) { console.log(message); }
export { intro as cancel, intro as outro };

export async function select({ message, options }: SelectOptions<string>) {
  const answer = answers.shift();
  assert.ok(isCancel(answer) || options.some(option => option.value === answer), message);
  return answer;
}

export async function confirm({ message }: ConfirmOptions) {
  const answer = answers.shift();
  assert.ok(isCancel(answer) || typeof answer === "boolean", message);
  return answer;
}

export async function text({ message, validate }: TextOptions) {
  while (true) {
    const answer = answers.shift();
    if (answer === interrupt) return answer;
    assert.ok(typeof answer === "string", message);
    const error = validate?.(answer);
    if (!error) return answer;
    console.log(String(error));
  }
}
export { text as password };
