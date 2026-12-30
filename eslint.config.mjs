import tseslint from "typescript-eslint";

// Keep larger existing handlers bounded without raising limits for unrelated files.
function limits(files, complexity, lines, depth = 5) {
  return {
    files,
    rules: {
      complexity: ["error", complexity],
      "max-depth": ["error", depth],
      "max-lines-per-function": ["error", lines],
    },
  };
}

export default [
  {
    ignores: ["**/dist/**", "skills/herdr-bots/scripts/**", "node_modules/**", ".scratch/**", ".worktrees/**", ".benchmark/**"],
  },
  {
    files: ["packages/*/src/**/*.{ts,tsx}", "scripts/**/*.{mjs,ts}", "test/**/*.{ts,mjs}"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: {
      "no-warning-comments": ["error", { terms: ["eslint-disable"] }],
      "@typescript-eslint/no-explicit-any": "error",
      "no-restricted-syntax": ["error", "TSAsExpression > TSAsExpression"],
      "@typescript-eslint/ban-ts-comment": ["error", {
        "ts-ignore": true, "ts-expect-error": true, "ts-nocheck": true,
      }],
      "@typescript-eslint/no-unused-vars": ["error", {
        args: "all", argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_",
      }],
      "@typescript-eslint/consistent-type-imports": "error",
      "no-duplicate-imports": ["error", { allowSeparateTypeImports: true }],
    },
  },
  limits(["packages/*/src/**/*.{ts,tsx}"], 50, 250),
  limits(["scripts/**/*.{mjs,ts}"], 35, 180),
  limits(["test/**/*.{ts,mjs}"], 35, 250),
  limits(["test/windows-regression.mjs", "test/support/{minimal-dom,pi-faux-harness}.mjs"], 35, 500),
  limits(["packages/board-ui/src/**/*.{ts,tsx}"], 50, 350),
  limits(["packages/board-ui/src/features/{fs-tree-browser/useFsBrowser,terminal-interactive/useTerminalEngine}.ts"], 50, 450),
  limits(["packages/board-ui/src/features/fs-tree-browser/watch-sync.ts"], 30, 160, 7),
  limits(["packages/board-ui/src/shared/lib/terminal-stream.ts", "packages/board/src/server/core.ts"], 30, 150, 6),
  limits(["packages/{board/src/cli/task,cli/src/commands/run}.ts"], 35, 310),
  limits(["packages/board/src/cli/ask.ts", "packages/bots/src/{adapters/index,tools/identity,tools/schema-validate}.ts",
    "packages/protocol/src/task-validation.ts"], 65, 160),
  limits(["packages/bots/src/adapters/pi/transcript.ts"], 85, 160),
  limits(["packages/bots/src/runner/doctor.ts"], 85, 300, 7),
  limits(["packages/bots/src/runner/plan.ts"], 135, 270),
  limits(["packages/board/src/server/routes-stream.ts"], 75, 470),
  limits(["packages/board/src/server/routes-workspace.ts"], 110, 330),
  limits(["packages/board/src/server/routes-terminal.ts"], 170, 335),
];
