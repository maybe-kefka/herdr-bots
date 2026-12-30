import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { HomeInput, RepoContext } from "../types.js";
import { isPersonalWorkspace, resolveBotsPaths } from "./paths.js";

function realOrResolve(targetPath: string): string {
  const abs = resolve(targetPath);
  try {
    return realpathSync(abs);
  } catch {
    return abs;
  }
}

export function isInsideDir(targetPath: string, baseDir: string): boolean {
  const rel = relative(realOrResolve(baseDir), realOrResolve(targetPath));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export function isInsideBotsHome(targetPath: string, homeOpts?: HomeInput): boolean {
  const paths = resolveBotsPaths(homeOpts);
  return isInsideDir(targetPath, isPersonalWorkspace(paths.home) ? paths.metaDir : paths.home);
}

export function safeJoinInside(baseDir: string, relPath: string): string {
  if (!relPath || typeof relPath !== "string") {
    throw new Error("Expected a non-empty relative file path.");
  }
  if (isAbsolute(relPath)) {
    throw new Error(`Path must be relative, got absolute path: "${relPath}"`);
  }
  const base = resolve(baseDir);
  const full = resolve(base, relPath);
  const rel = relative(base, full);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`Path escapes target directory: "${relPath}"`);
  }
  return full;
}

export function encodeRepoPath(absPath: string): string {
  const trimmed = resolve(absPath).replace(/[/\\]+$/, "");
  let encoded = trimmed.replace(/[:/\\]+/g, "--");
  if (!encoded.startsWith("--")) {
    encoded = `--${encoded}`;
  }
  if (!encoded.endsWith("--")) {
    encoded = `${encoded}--`;
  }
  return encoded;
}

export function resolveCanonicalRepoRoot(targetDir: string): string {
  const abs = realOrResolve(targetDir);
  if (!existsSync(abs)) {
    return abs;
  }

  const probeDir = statSync(abs).isDirectory() ? abs : dirname(abs);
  const res = spawnSync(
    "git",
    ["-C", probeDir, "rev-parse", "--path-format=absolute", "--git-common-dir"],
    { encoding: "utf8" }
  );

  let gitCommonDir = res.status === 0 ? res.stdout.trim() : "";
  if (!gitCommonDir) {
    const fallback = spawnSync("git", ["-C", probeDir, "rev-parse", "--git-common-dir"], {
      encoding: "utf8",
    });
    if (fallback.status === 0 && fallback.stdout.trim()) {
      gitCommonDir = resolve(probeDir, fallback.stdout.trim());
    }
  }

  if (!gitCommonDir) {
    return probeDir;
  }

  const resolvedGitDir = realOrResolve(gitCommonDir);
  if (basename(resolvedGitDir) === ".git") {
    return dirname(resolvedGitDir);
  }
  return resolvedGitDir;
}

export function resolveRepoContext({
  cwd,
  repo = null,
  noRepo = false,
  homeOpts,
}: {
  cwd?: string;
  repo?: string | null;
  noRepo?: boolean;
  homeOpts?: HomeInput;
} = {}): RepoContext | null {
  if (noRepo) return null;

  const paths = resolveBotsPaths(homeOpts);
  const rawTarget = repo ? resolve(repo) : cwd ? resolve(cwd) : null;
  if (!rawTarget) return null;

  if (!repo && isInsideBotsHome(rawTarget, paths.home)) {
    return null;
  }

  const repoRoot = resolveCanonicalRepoRoot(rawTarget);
  const encoded = encodeRepoPath(repoRoot);
  const dir = join(paths.repoDocsDir, encoded);
  const agentsPath = join(dir, "AGENTS.md");
  const skillsPath = join(dir, "skills");

  return {
    repoRoot,
    encoded,
    dir,
    exists: existsSync(dir) && statSync(dir).isDirectory(),
    agentsFile: existsSync(agentsPath) && statSync(agentsPath).isFile() ? agentsPath : null,
    skillsDir: existsSync(skillsPath) && statSync(skillsPath).isDirectory() ? skillsPath : null,
  };
}

export function listRepoDocs(homeOpts?: HomeInput) {
  const paths = resolveBotsPaths(homeOpts);
  if (!existsSync(paths.repoDocsDir)) return [];

  const items: Array<{ encoded: string; dir: string; hasAgents: boolean; skills: string[] }> = [];
  for (const entry of readdirSync(paths.repoDocsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(paths.repoDocsDir, entry.name);
    const agentsPath = join(dir, "AGENTS.md");
    const skillsPath = join(dir, "skills");
    const skillNames =
      existsSync(skillsPath) && statSync(skillsPath).isDirectory()
        ? readdirSync(skillsPath, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => d.name)
            .sort()
        : [];

    items.push({
      encoded: entry.name,
      dir,
      hasAgents: existsSync(agentsPath) && statSync(agentsPath).isFile(),
      skills: skillNames,
    });
  }

  return items.sort((a, b) => a.encoded.localeCompare(b.encoded));
}

export function readRepoDoc({
  cwd,
  repo,
  file = "AGENTS.md",
  homeOpts,
}: {
  cwd?: string;
  repo?: string | null;
  file?: string;
  homeOpts?: HomeInput;
} = {}) {
  const ctx = resolveRepoContext({ cwd, repo, homeOpts });
  if (!ctx) {
    throw new Error(
      "Could not resolve a target repository. Pass --repo <path> or run from inside a target repository."
    );
  }
  const targetFile = safeJoinInside(ctx.dir, file);
  if (!existsSync(targetFile)) {
    throw new Error(`Repo memory file not found: ${targetFile}`);
  }
  return {
    ...ctx,
    file: targetFile,
    content: readFileSync(targetFile, "utf8"),
  };
}

export function writeRepoDoc({
  cwd,
  repo,
  file = "AGENTS.md",
  content,
  append = false,
  homeOpts,
}: {
  cwd?: string;
  repo?: string | null;
  file?: string;
  content: string;
  append?: boolean;
  homeOpts?: HomeInput;
}) {
  if (typeof content !== "string") {
    throw new Error("Missing content to write.");
  }
  const ctx = resolveRepoContext({ cwd, repo, homeOpts });
  if (!ctx) {
    throw new Error(
      "Could not resolve a target repository. Pass --repo <path> or run from inside a target repository."
    );
  }
  const targetFile = safeJoinInside(ctx.dir, file);
  mkdirSync(dirname(targetFile), { recursive: true });

  if (append && existsSync(targetFile)) {
    const existing = readFileSync(targetFile, "utf8");
    const sep = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
    writeFileSync(targetFile, `${existing}${sep}${content}`, "utf8");
  } else {
    writeFileSync(targetFile, content, "utf8");
  }

  return {
    ...ctx,
    file: targetFile,
    append: Boolean(append),
  };
}
