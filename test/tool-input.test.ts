import assert from "node:assert/strict";
import test from "node:test";
import { buildInputFromArgs, validateInput } from "@herdr-bots/bots/tools";

test("tool input errors identify each invalid field in nested array items", () => {
  const item = {
    type: "object",
    required: ["mode"],
    properties: {
      mode: { type: "string", enum: ["ro", "rw"] },
      enabled: { type: ["boolean", "null"] },
      labels: { type: "object", additionalProperties: { type: "string" } },
    },
    additionalProperties: false,
  };
  const schema = { type: "object", properties: { tools: { type: "array", items: item } } };
  assert.deepEqual(validateInput(schema, []), ["$: expected an object input"]);
  assert.deepEqual(validateInput(schema, { tools: {} }), ["$.tools: expected array"]);
  assert.deepEqual(validateInput(schema, { tools: [
    { mode: "ro", enabled: false }, { mode: "rw", enabled: null, labels: { team: "qa" } },
  ] }), []);
  assert.deepEqual(validateInput(schema, { tools: [
    [], { extra: 1 }, { mode: "admin", enabled: 0 }, { mode: 1, labels: { team: false } },
  ] }), [
    "$.tools[0]: expected object",
    "$.tools[1].mode: required property is missing",
    "$.tools[1].extra: unexpected property",
    '$.tools[2].mode: expected one of ["ro","rw"]',
    "$.tools[2].enabled: expected boolean or null",
    "$.tools[3].mode: expected string",
    "$.tools[3].labels.team: expected string",
  ]);
});

test("tool input accepts inclusive limits and reports the violated constraint at each boundary", () => {
  const schema = {
    type: "object",
    properties: {
      count: { type: "integer", minimum: 0, maximum: 2 },
      rate: { type: "number", exclusiveMinimum: 0, exclusiveMaximum: 1, multipleOf: 0.1 },
      name: { type: "string", minLength: 1, maxLength: 3, pattern: "^[a-z]*$" },
      ids: { type: "array", minItems: 1, maxItems: 2, uniqueItems: true },
    },
  };
  assert.deepEqual(validateInput(schema, { count: 0, rate: 0.3, name: "a", ids: [1] }), []);
  assert.deepEqual(validateInput(schema, { count: 2, rate: 0.9, name: "abc", ids: [1, 2] }), []);
  const failures: [Record<string, unknown>, string][] = [
    [{ count: -1 }, "$.count: must be >= 0"],
    [{ count: 3 }, "$.count: must be <= 2"],
    [{ count: 1.5 }, "$.count: expected integer"],
    [{ rate: Infinity }, "$.rate: expected number"],
    [{ rate: 0 }, "$.rate: must be > 0"],
    [{ rate: 1 }, "$.rate: must be < 1"],
    [{ rate: 0.15 }, "$.rate: must be a multiple of 0.1"],
    [{ name: "" }, "$.name: expected at least 1 characters"],
    [{ name: "abcd" }, "$.name: expected at most 3 characters"],
    [{ name: "A" }, "$.name: does not match pattern ^[a-z]*$"],
    [{ ids: [] }, "$.ids: expected at least 1 items"],
    [{ ids: [1, 2, 3] }, "$.ids: expected at most 2 items"],
    [{ ids: [1, 1] }, "$.ids: expected unique items"],
  ];
  for (const [input, error] of failures) assert.deepEqual(validateInput(schema, input), [error], error);
});

test("--arg uses nested field types and identifies the failing element during conversion", () => {
  const options = {
    type: "object",
    additionalProperties: false,
    properties: {
      ids: { type: "array", items: { type: "integer" } },
      scale: { type: ["number", "null"] },
      format: { anyOf: [{ type: "integer", minimum: 1 }, { const: "auto" }] },
      flags: { type: "object", additionalProperties: { type: "boolean" } },
    },
  };
  const schema = { type: "object", properties: { options, "options.id": { type: "string" } } };
  const input = buildInputFromArgs(schema, [
    { key: "options.id", value: "007" },
    { key: "options.ids", value: "1, 2" },
    { key: "options.scale", value: "0.5" },
    { key: "options.format", value: "auto" },
    { key: "options.flags.verbose", value: "false" },
  ]);
  assert.deepEqual(input, {
    "options.id": "007",
    options: { ids: [1, 2], scale: 0.5, format: "auto", flags: { verbose: false } },
  });
  assert.deepEqual(validateInput(schema, input), []);
  const failures = [
    ["options.ids", "1, 2.5", '$.options.ids[1]: expected an integer, got "2.5"'],
    ["options.ids", "[1,", "$.options.ids: invalid JSON array"],
    ["options.scale", " ", "$.options.scale: expected a number"],
    ["options.scale", "1e999", '$.options.scale: expected a number, got "1e999"'],
    ["options.format", "0", '$.options.format: value "0" does not match any allowed type'],
    ["options.flags.verbose", "yes", '$.options.flags.verbose: expected true or false, got "yes"'],
    ["options.missing", "1", "$.options.missing: unexpected property"],
  ];
  for (const [key, value, message] of failures) {
    assert.throws(() => buildInputFromArgs(schema, [{ key, value }]), new Error(message));
  }
});
