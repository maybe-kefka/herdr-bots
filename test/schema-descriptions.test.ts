import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

test("launch bindings and fallback items share the same Draft-07 reference", () => {
  const schema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets/schemas/config.schema.json"), "utf8"));
  const { properties, definitions } = schema;
  const ref = { $ref: "#/definitions/launchRef" };
  assert.deepEqual(properties.launches.additionalProperties, { $ref: "#/definitions/launch" });
  assert.deepEqual(definitions.launchRef.oneOf, [
    properties.launches.additionalProperties, { type: "string", pattern: "^[a-z0-9][a-z0-9_-]*$" },
  ]);
  assert.equal(properties.launches.propertyNames.pattern, definitions.launchRef.oneOf[1].pattern);
  assert.deepEqual(properties.defaults.allOf, [{ $ref: "#/definitions/settings" }]);
  assert.deepEqual(properties.bots.additionalProperties, { $ref: "#/definitions/botSettings" });
  const botSettings = definitions.botSettings;
  assert.deepEqual(botSettings.properties.spawn.allOf, [{ $ref: "#/definitions/localSpawnPolicy" }]);
  assert.equal(botSettings.type, "object");
  for (const section of [definitions.settings, properties.roles.additionalProperties]) {
    assert.equal(section.additionalProperties, false);
    assert.equal(Object.hasOwn(section.properties, "spawn"), false);
  }
  const { spawn: _spawn, ...shared } = botSettings.properties;
  assert.deepEqual(shared, definitions.settings.properties);
  assert.equal(botSettings.additionalProperties, false);
  assert.deepEqual(definitions.settings.properties.launch.allOf, [ref]);
  assert.deepEqual(properties.roles.additionalProperties.properties.launch.allOf, [ref]);
  assert.deepEqual(definitions.launch.properties.fallback.items, ref);
});

test("all offline schema properties provide editor documentation", () => {
  const dir = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/assets/schemas");
  const files = readdirSync(dir).filter(name => name.endsWith(".schema.json"));
  assert.ok(files.length > 0);

  function check(node: unknown, path: string) {
    if (!node || typeof node !== "object") return;
    if ("properties" in node && node.properties && typeof node.properties === "object") {
      for (const [name, field] of Object.entries(node.properties)) {
        const key = `${path}.properties.${name}`;
        assert.ok(typeof field.description === "string" && field.description.trim(), key);
        // Draft 7 忽略 $ref 的同级说明。用 allOf 引用公共定义，让属性保留独立提示。
        assert.ok(!("$ref" in field), key);
      }
    }
    for (const [name, child] of Object.entries(node)) check(child, `${path}.${name}`);
  }

  for (const file of files) {
    const bundled = readFileSync(join(dir, file), "utf8");
    assert.equal(bundled, readFileSync(join(PACKAGE_ROOT, "assets/schemas", file), "utf8"));
    check(JSON.parse(bundled), file);
  }
});

test("schema descriptions cover current launch, trust, board and tools controls", () => {
  const config = readFileSync(join(PACKAGE_ROOT, "assets/schemas/config.schema.json"), "utf8");
  for (const field of ["launches", "trustedRoots", "board", "tools", "skills", "launch"]) {
    assert.ok(config.includes(`"${field}"`), `config schema must describe ${field}`);
  }
  assert.match(config, /fallback/i);
  const skill = JSON.parse(readFileSync(join(PACKAGE_ROOT, "skills/herdr-bots/package.json"), "utf8"));
  assert.deepEqual(Object.keys(skill).sort(), ["bin", "engines", "name", "private", "version"]);
});
