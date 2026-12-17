import { realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, sep } from "node:path";
import type { AgentAdapter, ProjectTrust, TrustPolicy } from "../types.js";

export function canonicalDirectory(path: string): string | null {
  try {
    const real = realpathSync.native(path);
    return statSync(real).isDirectory() ? real : null;
  } catch {
    return null;
  }
}

function matchRoot(cwd: string, roots: string[]): string | null {
  if (!roots.length) return null;
  const target = canonicalDirectory(cwd);
  if (!target) return null;
  for (const path of roots) {
    const root = canonicalDirectory(path);
    if (!root) continue;
    const rel = relative(root, target);
    if (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep)) return root;
  }
  return null;
}

export function supportsProjectTrust(adapter: AgentAdapter): boolean {
  return adapter.capabilities.includes("project-trust");
}

// 只按调用方配置和实际启动目录判断，仓库记忆、peer 路由和 Git 主工作树均不授予信任。
export function resolveProjectTrust(
  adapter: AgentAdapter, cwd: string, requested: TrustPolicy = "inherit", roots: string[] = []
): ProjectTrust {
  const matchedRoot = requested === "inherit" ? matchRoot(cwd, roots) : null;
  const supported = supportsProjectTrust(adapter);
  const decision = matchedRoot ? "always" : requested;
  if (!supported && decision !== "inherit") {
    const reason = `Adapter "${adapter.name}" does not support per-launch project trust`;
    if (decision === "never") throw new Error(`${reason}. Cannot enforce trust=never.`);
    return {
      requested, matchedRoot, supported, effective: "inherit",
      warning: `${reason}. Using native project trust. A prompt may require manual approval.`,
    };
  }
  return { requested, matchedRoot, supported, effective: decision };
}
