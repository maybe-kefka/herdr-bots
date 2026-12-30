import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createModels } from "@earendil-works/pi-ai";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

test("root devDependencies pins @earendil-works/pi-ai for deterministic faux testing with runtime deps unchanged", async () => {
  const pkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), [
    "@clack/prompts", "commander", "jsonc-parser", "picocolors",
  ]);
  assert.equal(pkg.dependencies["@earendil-works/pi-ai"], undefined);
  assert.equal(pkg.devDependencies["@earendil-works/pi-ai"], "1.11.0");
  assert.equal(pkg.devDependencies["@earendil-works/pi-tui"], "1.11.0");

  const lock = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package-lock.json"), "utf8")) as {
    packages: Record<string, { version?: string; resolved?: string; integrity?: string; devDependencies?: Record<string, string> }>;
  };
  assert.equal(lock.packages[""].devDependencies?.["@earendil-works/pi-ai"], "1.11.0");
  const entry = lock.packages["node_modules/@earendil-works/pi-ai"];
  assert.equal(entry?.version, "1.11.0");
  assert.match(entry?.resolved ?? "", /^https:\/\/registry\.npmjs\.org\/@earendil-works\/pi-ai\/-/);
  assert.ok(entry?.integrity);
  assert.equal(existsSync(join(PACKAGE_ROOT, "node_modules/@earendil-works/pi-ai/dist/providers/faux.js")), true);

  const skillPkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "skills/herdr-bots/package.json"), "utf8")) as Record<string, unknown>;
  assert.deepEqual(Object.keys(skillPkg).sort(), ["bin", "engines", "name", "private", "version"]);
  assert.equal("dependencies" in skillPkg, false);
  assert.equal("devDependencies" in skillPkg, false);
  for (const name of readdirSync(join(PACKAGE_ROOT, "skills/herdr-bots/scripts/chunks"))) {
    assert.equal(readFileSync(join(PACKAGE_ROOT, "skills/herdr-bots/scripts/chunks", name), "utf8").includes("@earendil-works/pi-ai"), false);
  }

  const faux = fauxProvider({ models: [{ id: "faux-1", name: "Faux Test" }] });
  const models = createModels();
  models.setProvider(faux.provider);
  faux.setResponses([fauxAssistantMessage("deterministic faux answer")]);
  const response = await models.complete(faux.getModel(), {
    messages: [{ role: "user", content: "hello", timestamp: 1 }],
  });
  const text = response.content.filter(block => block.type === "text").map(block => block.text).join("");
  assert.equal(text, "deterministic faux answer");
  assert.equal(response.provider, "faux");
  assert.equal(response.usage.cost.total, 0);
  assert.equal(faux.state.callCount, 1);
});
