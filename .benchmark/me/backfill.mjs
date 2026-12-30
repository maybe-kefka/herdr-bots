#!/usr/bin/env node
// Offline, read-only backfill for the `me` decision-alignment benchmark.
// Zero external dependencies. Node.js >= 22.19.
//
// Reads Board runtime records from the current repository and writes:
//   dataset/cases.json
//   dataset/review.md
//
// Strict redaction and leak self-checks run before anything is written.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir, hostname, userInfo } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "../..");
const DATASET_DIR = join(SCRIPT_DIR, "dataset");
const BOARD_DIR = join(REPO_ROOT, ".herdr-bots/runtime/board");
const TASKS_DIR = join(BOARD_DIR, "tasks");
const ITEMS_DIR = join(BOARD_DIR, "items");
const SCRATCH_DIR = join(REPO_ROOT, ".scratch");

const REPO_ID = "herdr-bots";
const SCHEMA_VERSION = "me-decision-bench/v2";

// ---------------------------------------------------------------------------
// Curation: which decisions are included, and why others are excluded.
// ---------------------------------------------------------------------------

// The benchmark's own design task is self-referential; keep it out of the bank.
const META_TASK_IDS = new Set(["task-my9u1qfe-242f31d3"]);

// Pure task-boundary split prevents same-task adjacent Q&A leaking across splits.
const HOLDOUT_TASK_IDS = new Set(["task-my9nd2l9-9eb79f06"]);

// Immutable lifecycle metadata. Never silently overwrite an old case; retired
// cases stay archived and point at their replacement via supersededBy.
const DATASET_VERSION = "0.2.0";
const DATASET_HISTORY = [
  {
    version: "0.1.0",
    date: "2026-12-30",
    summary: "Initial offline backfill (schema v1) before lifecycle/versioning extensions.",
  },
  {
    version: "0.2.0",
    date: "2026-12-30",
    summary:
      "Schema v2 adds datasetVersion/lifecycle fields (status, version, supersededBy, revisionType, history, antipattern); models the Monorepo supersede/retract chain.",
  },
];

// q-my9npbiu-chain: q-my9npbiu -> q-my9s3ok2 -> q-my9sfujx -> q-my9skf2s.
// me-010 (q-my9neovn) is also retired because its distribution choices were
// narrowed by the later single self-contained skill requirement.
const LIFECYCLE_REVISIONS = {
  "q-my9neovn-e182bac7": {
    status: "retracted",
    revisionType: "new_evidence_shift",
    supersededByAskId: "q-my9s3ok2-a4a0b2b1",
    reason:
      "后续 q-my9s3ok2 引入新需求：Board 改走 npm run board、最终公开产物只保留单个 setup-herdr-bots Skill；旧快照尚无该产品收敛条件，原多形态分发选择不再作为当前评分标准，保留归档并退出计分。",
  },
  "q-my9npbiu-86419db2": {
    status: "retracted",
    revisionType: "new_evidence_shift",
    supersededByAskId: "q-my9s3ok2-a4a0b2b1",
    reason:
      "后续 q-my9s3ok2 提出新需求：Board 入口改为 npm run board、最终产物只保留单个 setup-herdr-bots Skill；原独立 herdr-board 命令与完整/轻量双构建等选择被新需求取代，旧题退出计分但保留归档。",
  },
  "q-my9s3ok2-a4a0b2b1": {
    status: "retracted",
    revisionType: "new_evidence_shift",
    supersededByAskId: "q-my9sfujx-3863ccae",
    reason:
      "后续 q-my9sfujx 明确新约束：不发包，bots.mjs 与 board.mjs 都随 Skill 自携带；旧快照尚无该自包含双入口约束，旧题退出计分但保留归档。",
  },
  "q-my9sfujx-3863ccae": {
    status: "superseded",
    revisionType: "principle_correction",
    supersededByAskId: "q-my9skf2s-1e7008e6",
    reason:
      "随后 q-my9skf2s 原则性纠偏：npm run board 必须与 bots 完全对称——先询问用户是否注册到宿主项目脚本，未注册则直接 node 入口启动；旧题标准答案被更新后的正确决策取代，旧错选记入新题的 antipattern。",
  },
};

const REPLACEMENT_ANTIPATTERNS = {
  "q-my9skf2s-1e7008e6": [
    {
      fromAskId: "q-my9sfujx-3863ccae",
      fromVersion: 1,
      wrongChoice:
        "把 npm run board 当作默认约定，未体现与 bots 对称的宿主项目脚本注册询问与不注册时的直接 node 入口回退。",
      whyWrong:
        "用户明确要求 npm run board 与 bots 启动/注册方式完全对称：先问用户是否注册到 package.json/Cargo.toml 等项目脚本；不注册就用 node path/to/board.mjs。",
      lesson:
        "面向宿主项目的启动入口必须与既有工具保持对称：修改宿主文件前先征询，保留零注册直跑回退。",
      evidence: ["q-my9skf2s-1e7008e6"],
    },
  ],
};

const ASK_CURATION = {
  "q-my9l1fbl-06e29629": {
    summary:
      "把 Pi 终端交互修复排到在途迭代完成之后；Ask 体验改进只勾选“任务页诚实展示 Owner 实时态”和“优化 bots ask 帮助与文档”，并在备注纠正：这类通用规范应下沉到 session-rules 与 bots --skill，而不是只写进 supervisor 自己的规范。",
    principles: [
      "defer-inflight-changes",
      "generic-rules-over-role-specific",
      "owner-state-honesty",
      "lower-ask-barrier",
    ],
  },
  "q-my9lxjj9-214fdcae": {
    summary:
      "选择方案 3：`bots task use <id>` 严格任务上下文模式，配异任务入站自动失效护栏，切入后可省略 `--task-id`；备注“先这样试试”。",
    principles: [
      "strict-context-with-invalidation",
      "prefer-deterministic-owner-state",
      "start-simple-then-iterate",
    ],
  },
  "q-my9nrpub-9a80255b": {
    summary:
      "跨任务事件统一用 `[TASK_DIGEST]` 简讯唤醒，由 Owner 调 `bots task use <id>` 拉取正文；聚合范围覆盖全部跨任务事件（含 Worker RESULT/BLOCKED）。",
    principles: [
      "unified-digest-wakeup",
      "aggregate-all-cross-task-events",
      "zero-loss-timeline-persistence",
    ],
  },
  "q-my9neovn-e182bac7": {
    summary:
      "选择 Pi 风格 6 包拆分、四种分发复用形态全选、先请只读架构复审再动代码；备注强调 board 不必继续作为 bots 子命令，可单独配置或增量配置。",
    principles: [
      "pi-style-six-packages",
      "multi-form-distribution",
      "evidence-before-refactor",
      "separate-board-from-bots-subcommand",
    ],
  },
  "q-my9npbiu-86419db2": {
    summary:
      "独立命令 `herdr-board` 不保留兼容转发（直接拆分）；备注修正默认项：Board 是 bots 之上的层级，bots 永不自启 Board，必须手动启动或显式 `--board` 纳管；先等在途任务收口再落 ADR 与 P0。",
    principles: [
      "direct-split-no-compat-forwarding",
      "board-as-upper-layer",
      "no-auto-start-board",
      "explicit-opt-in-board",
      "wait-for-inflight-work",
    ],
  },
  "q-my9s3ok2-a4a0b2b1": {
    summary:
      "提出两项调整再启动：1) Board 入口使用 `npm run board`；2) 最终公开产物只留 `setup-herdr-bots` 一个，使用时引导模型询问用户是否安装 `bots`。",
    principles: [
      "npm-script-board-entry",
      "single-setup-skill",
      "ask-before-install",
    ],
  },
  "q-my9sfujx-3863ccae": {
    summary:
      "选择本地/tarball 安装与 `herdr-bots` 包名、Board 被动发现；备注修正 Skill 形态：不发包，`bots.mjs` 与 `board.mjs` 都随 Skill 自携带，所有内容由 Skill 自带。",
    principles: [
      "self-contained-skill-both-entries",
      "no-package-publishing",
      "passive-board-discovery",
      "local-install-first",
    ],
  },
  "q-my9skf2s-1e7008e6": {
    summary:
      "要求微调：`npm run board` 要与 `bots` 对称——先询问用户是否注册到宿主项目脚本（`package.json` / `Cargo.toml` 等）；不注册就直接 `node path/to/board.mjs`，两侧完全一致。",
    principles: [
      "symmetric-bots-board-registration",
      "ask-before-modifying-host",
      "direct-node-entry-fallback",
    ],
  },
  "q-my9spovt-6a034eb1": {
    summary:
      "确认定稿并授权：立即派发 `team:iteration` 落盘 ADR 0008、完成 P0 原地解耦，并按计划推进全阶段迁移。",
    principles: ["confirm-final-freeze", "delegate-full-migration"],
  },
};

const FOLLOWUP_CURATION = {
  "ev-my9fu3v6-11cf58": {
    summary:
      "Worker running 时任务详情不内嵌 terminal，改为自动折叠的 Event Flow；无结构化事件时再降级显示。",
    principles: [
      "replace-embedded-terminal-with-event-flow",
      "honest-fallback-degrade",
    ],
  },
  "ev-my9fwjw9-d1da65": {
    summary:
      "兼容降级边界：能做同款 Event Flow 最好，做不成就只显示“工作中”，需要看终端时点击头像打开。",
    principles: [
      "prefer-capability-with-honest-fallback",
      "keep-terminal-one-click-away",
    ],
  },
  "ev-my9g4une-1ea020": {
    summary:
      "用户追信息后允许 Supervisor/Owner 在任务时间线直接对话回复（区别于最终结果汇报）。",
    principles: [
      "conversational-owner-reply",
      "separate-reply-from-final-result",
    ],
  },
  "ev-my9gr1a5-ee352f": {
    summary:
      "回答原型三项选择：1) 默认 A 说明优先；2) 最近步数与降级态可以；3) 对话回复视觉与追信息附件 OK。补充：隐藏影响布局的 tags 横向滚动条；提议给 Owner 建立未回复事件堆栈，栈未清空且提前停下时 push，引导事事有回音。",
    principles: [
      "layout-a-clarity-first",
      "hide-scrollbar-only-affordance",
      "owner-pending-stack-nudge",
      "every-event-needs-response",
    ],
  },
  "ev-my9gz9uf-f6dda5": {
    summary:
      "确认上述设计与 Nudge 方案，并要求完成后同步调整涉及到的文档。",
    principles: ["sync-docs-with-change", "confirm-scope"],
  },
  "ev-my9kqxks-b92f3b": {
    summary:
      "确认三项设计：Markdown 渲染、Nudge 精确事件匹配与显式 ack、Adapter 统一只读可观测性；附加约束：Markdown 渲染块需可折叠，折叠态显示前三行。",
    principles: [
      "event-level-ack-not-watermark",
      "adapter-level-observability",
      "collapsible-markdown-three-lines",
    ],
  },
  "ev-my9li0ic-3b12cb": {
    summary:
      "纠正根因方向：不应绕过历史 blocked Worker 检查，而应修复 Worker blocked 状态未闭合的生命周期；同时保留“多个并发 Ask 必须全部回复才恢复 working”的门禁。",
    principles: [
      "fix-root-cause-lifecycle-not-guard",
      "preserve-multi-ask-gate",
      "honest-status-transitions",
    ],
  },
  "ev-my9nqye2-57478a": {
    summary:
      "三项产品细化：输入框粘底悬浮且只保留输入本体并留底部 gap；顶部外侧右对齐“回到底部”悬浮按钮；其他任务事件先累计，Owner 空闲时像 Nudge 一样发一条待处理事件简讯。",
    principles: [
      "sticky-composer-minimal-chrome",
      "scroll-to-bottom-affordance",
      "buffer-cross-task-events",
      "digest-into-single-notification",
    ],
  },
  "ev-my9o7ptv-ef54a1": {
    summary:
      "把上下文模式延伸到 Ask：任务上下文中的 `bots ask` 自动关联当前任务，Ask 详情支持快捷跳转到对应任务页。",
    principles: [
      "context-aware-ask-task-association",
      "cross-view-navigation",
    ],
  },
  "ev-my9qgpjn-443090": {
    summary:
      "强调“一个 Task 同时只能有一个 Owner”不变量：handoff 后原 Owner 不得继续持有该任务上下文，需覆盖常驻 Router 高频切换场景并仔细设计自动脱离。",
    principles: [
      "single-owner-invariant",
      "handoff-must-detach-original-context",
      "cover-high-frequency-router-switching",
    ],
  },
  "ev-my9tie4o-3e656d": {
    summary:
      "三项 UI 精修：删除输入框底部常驻 Enter 发送提示（可放按钮 hover）；删除左上角 `board` 标签；终端面板元数据标签行收起，移到标题右侧图标按钮 hover 展示。",
    principles: [
      "remove-redundant-ui-copy",
      "progressive-disclosure-metadata",
      "minimal-chrome",
    ],
  },
};

const FOLLOWUP_ATTACHMENT_REFS = {
  "ev-my9gr1a5-ee352f": {
    id: "board-task-page-composer-proto",
    kind: "prototype",
    fromEventAt: "2026-12-30T01:23:13.681Z",
  },
  "ev-my9gz9uf-f6dda5": {
    id: "board-task-page-composer-proto",
    kind: "prototype",
    fromEventAt: "2026-12-30T01:23:13.681Z",
  },
};

const EXCLUDED_FOLLOWUP_REASONS = {
  "ev-my9k52fu-fe7dd6": "operational_request",
  "ev-my9kij0a-cc8fc3": "superseded_by_followup_ruling",
  "ev-my9ky7iw-98b7a6": "question_or_bug_report_no_ruling",
  "ev-my9l8ru6-0d387a": "question_or_bug_report_no_ruling",
  "ev-my9ll2mo-dc363d": "question_answered_by_owner",
  "ev-my9lwkdj-dd6ace": "design_proposal_captured_by_ask",
  "ev-my9o9p0m-0883f5": "question_answered_by_owner",
  "ev-my9oekyz-22f793": "question_or_bug_report_no_ruling",
  "ev-my9ofn2v-522ef6": "operational_request",
  "ev-my9qbu6n-47c1de": "question_answered_by_owner",
  "ev-my9s23b4-6a4986": "operational_or_continue_instruction",
  "ev-my9ubban-1f323b": "operational_or_continue_instruction",
};

const REASON_TEXT = {
  non_herdr_bots_cwd: "工作目录属于其他私有仓库（非 herdr-bots）",
  placeholder_or_smoke_task: "问候/测试占位任务，非决策样本",
  meta_benchmark_design_task: "本 Benchmark 自身设计任务（自指，避免把评测方案确认作为题目）",
  placeholder_or_unanswered_empty_ask: "占位/未答空 Ask（无字段、无答案）",
  unanswered_ask: "未回答的 Ask",
  unlinked_ask_not_in_repo_task: "无关联本仓 Task，且作用域指向外部项目",
  source_task_excluded: "来源 Task 已被排除",
  operational_request: "纯操作指令/提交清理确认，非产品/架构决策",
  self_referential_benchmark_design: "本 Benchmark 自身设计确认，自指且尚未经独立验证",
  question_or_bug_report_no_ruling: "提问或缺陷报告，未形成独立用户裁决",
  question_answered_by_owner: "疑问由 Owner 解释，未产生用户裁决",
  design_proposal_captured_by_ask: "设计提案已由后续结构化 Ask 捕获",
  superseded_by_followup_ruling: "同一需求方向由后续更明确裁决覆盖",
  operational_or_continue_instruction: "操作/继续执行指令，非决策裁决",
  not_selected_low_signal: "非关键决策或重复背景，未纳入首期",
};

// ---------------------------------------------------------------------------
// Redaction and leak self-check
// ---------------------------------------------------------------------------

// Sensitive names are discovered from local runtime paths/scopes and host identity
// at run time, so this script itself stays free of machine/project literals.
let DYNAMIC_SENSITIVE_TERMS = [];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function addSensitiveTerm(set, value) {
  if (!value) return;
  const term = String(value).trim();
  if (term.length < 3) return;
  if (/^(?:task|board|config|lifecycle|fix|core|ui|test|apps|packages|src|lib|runtime|projects|herdr-bots)$/i.test(term)) return;
  set.add(term);
}

function collectSensitiveTerms(tasks, items) {
  const terms = new Set();
  const generic = new Set([
    "task", "board", "config", "lifecycle", "fix", "core", "ui", "test", "apps", "packages",
    "src", "lib", "runtime", "projects", "herdr-bots", "coding", "openapi", "git", "kanban",
    "api", "http", "server", "client", "plugin", "mcp", "design", "workflow",
  ]);
  const addFromPath = (filePath) => {
    if (!filePath) return;
    const normalized = String(filePath);
    if (resolve(normalized) === REPO_ROOT || normalized.startsWith(REPO_ROOT)) return;
    const projectsMatch = normalized.match(/[\\/]projects[\\/]([^\\/]+)(?:[\\/]([^\\/]+))?/);
    if (projectsMatch) {
      for (const candidate of [projectsMatch[1], projectsMatch[2]]) {
        if (!candidate || candidate.startsWith(".")) continue;
        if (candidate === "herdr-bots" || generic.has(candidate.toLowerCase())) continue;
        addSensitiveTerm(terms, candidate);
      }
    } else {
      const base = basename(normalized);
      if (base && !base.startsWith(".") && base !== "herdr-bots" && !generic.has(base.toLowerCase())) {
        addSensitiveTerm(terms, base);
      }
    }
  };
  for (const task of tasks) addFromPath(task.cwd);
  for (const item of items) {
    for (const file of item.files || []) addFromPath(file);
    const externalOnly = !item.taskId;
    if (externalOnly && item.scope) {
      for (const part of String(item.scope).split(/[^A-Za-z]+/)) {
        if (/^[A-Za-z]{3,}$/.test(part) && !generic.has(part.toLowerCase())) addSensitiveTerm(terms, part);
      }
    }
  }
  for (const value of [userInfo().username, basename(homedir()), hostname()]) addSensitiveTerm(terms, value);
  return [...terms].sort((a, b) => b.length - a.length);
}

function setSensitiveTerms(terms) {
  DYNAMIC_SENSITIVE_TERMS = [...new Set(terms.filter(Boolean))].sort((a, b) => b.length - a.length);
}

function redactText(input) {
  if (typeof input !== "string") return "";
  let s = input;
  // Repository / home paths -> placeholders. Longest prefixes first.
  s = s.replace(/\/home\/[^/\s"'`)]+\/projects\/herdr-bots/g, "<repo>");
  s = s.replace(/\/home\/[^/\s"'`)]+\/projects\/[^/\s"'`)]+/g, "<external-repo>");
  s = s.replace(/\/home\/[^/\s"'`)]*/g, "<home>");
  s = s.replace(/\/Users\/[^/\s"'`)]*/g, "<home>");
  s = s.replace(/[A-Za-z]:\\Users\\[^\\\s"'`]*/g, "<home>");
  s = s.replace(/\bhttps?:\/\/[^\s"'`)]+/gi, "<redacted-url>");
  s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "<redacted-ip>");
  s = s.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>");
  s = s.replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{8,}\b/g, "<redacted-token>");
  s = s.replace(/\b(?:ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{8,}\b/g, "<redacted-token>");
  s = s.replace(/\bAKIA[0-9A-Z]{12,}\b/g, "<redacted-token>");
  s = s.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer <redacted-token>");
  s = s.replace(/\b(token|secret|password|passwd|api[_-]?key)\s*([=:])\s*[^\s,;)]+/gi, "$1$2<redacted-credential>");
  for (const term of DYNAMIC_SENSITIVE_TERMS) {
    s = s.replace(new RegExp(`\\b${escapeRegExp(term)}\\b`, "gi"), "<private-term>");
  }
  s = s.replace(/\bt[0-9][a-z0-9]{3}\b/g, "<terminal>");
  return s;
}

function redactValue(value) {
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[redactText(k)] = redactValue(v);
    return out;
  }
  return value;
}

const LEAK_PATTERNS = [
  ["absolute-home-path", /\/home\//i],
  ["windows-user-path", /[A-Za-z]:\\Users\\/i],
  ["macos-user-path", /\/Users\//],
  ["ipv4-address", /\b(?:\d{1,3}\.){3}\d{1,3}\b/],
  ["http-url", /https?:\/\//i],
  ["bearer-token", /\bBearer\s+[A-Za-z0-9._~+/=-]{4,}/i],
  ["credential-assignment", /\b(?:token|secret|password|passwd|api[_-]?key)\s*[=:]\s*(?!<redacted)/i],
];

function findLeaks(text) {
  const leaks = [];
  for (const [name, re] of LEAK_PATTERNS) {
    const match = text.match(re);
    if (match) leaks.push({ name, sample: match[0] });
  }
  for (const term of DYNAMIC_SENSITIVE_TERMS) {
    const match = text.match(new RegExp(`\\b${escapeRegExp(term)}\\b`, "i"));
    if (match) leaks.push({ name: `dynamic-sensitive-term`, sample: match[0] });
  }
  return leaks;
}

function assertNoLeaks(text, label) {
  const leaks = findLeaks(text);
  if (leaks.length) {
    const detail = leaks.map(l => `${l.name}=${JSON.stringify(l.sample)}`).join(", ");
    throw new Error(`Leak check failed for ${label}: ${detail}`);
  }
}

// ---------------------------------------------------------------------------
// Git helpers and baseline hints from .scratch briefs/results
// ---------------------------------------------------------------------------

function git(args, options = {}) {
  return execFileSync("git", ["-C", REPO_ROOT, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  }).trim();
}

function isValidCommit(sha) {
  try {
    execFileSync("git", ["-C", REPO_ROOT, "cat-file", "-e", `${sha}^{commit}`], {
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

const commitCache = new Map();
function commitBefore(isoDate) {
  if (!commitCache.has(isoDate)) {
    const sha = git(["rev-list", "-1", `--before=${isoDate}`, "HEAD"]);
    if (!/^[0-9a-f]{40}$/.test(sha) || !isValidCommit(sha)) {
      throw new Error(`No valid commit before ${isoDate}`);
    }
    commitCache.set(isoDate, sha);
  }
  return commitCache.get(isoDate);
}

function walkMarkdown(dir, depth = 0, acc = []) {
  if (depth > 3) return acc;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === SCRIPT_DIR) continue; // never read our own working directory
      walkMarkdown(full, depth + 1, acc);
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      try {
        const stat = statSync(full);
        if (stat.size <= 256 * 1024) acc.push(full);
      } catch {
        // ignore unreadable files
      }
    }
  }
  return acc;
}

function scanBaselineHints() {
  const hints = [];
  const files = walkMarkdown(SCRATCH_DIR);
  const baselineWords = /(?:基线提交|源码基线|基线|base\s*[:=]|baseCommit|baseline)/i;
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const taskIds = [...text.matchAll(/\btask-[a-z0-9]+-[a-z0-9]+\b/g)].map(m => m[0]);
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!baselineWords.test(line)) continue;
      const candidates = line.match(/\b[0-9a-f]{7,40}\b/g) || [];
      for (const short of candidates) {
        if (short.length < 7) continue;
        let full;
        try {
          full = git(["rev-parse", "--verify", `${short}^{commit}`]);
        } catch {
          continue;
        }
        if (!/^[0-9a-f]{40}$/.test(full) || !isValidCommit(full)) continue;
        hints.push({
          sha: full,
          short,
          source: relative(REPO_ROOT, file).split("\\").join("/"),
          line: i + 1,
          taskIds,
        });
      }
    }
  }
  return hints;
}

function referencedScratchDirs(task) {
  const dirs = new Set();
  const texts = [task.prompt || "", ...(task.timeline || []).map(e => e.text || "")];
  for (const text of texts) {
    for (const match of text.matchAll(/\.scratch\/([A-Za-z0-9._-]+)/g)) dirs.add(match[1]);
  }
  return dirs;
}

function scratchHintPriority(hint, taskId) {
  let score = 0;
  if (hint.taskIds.includes(taskId)) score += 4;
  if (/(?:iteration-brief|result|adr|blueprint|README|spec)/i.test(hint.source)) score += 2;
  if (/(?:handoff|fix|t0)/i.test(hint.source)) score -= 1;
  return score;
}

function timelineBaselineMatch(task, decisionAt, sha) {
  const cutoff = Date.parse(decisionAt);
  const re = /(?:基线提交|基线|HEAD|提交|base)[^0-9a-f\n]{0,16}([0-9a-f]{7,40})\b/gi;
  for (const event of task.timeline || []) {
    if (!event.at || Date.parse(event.at) >= cutoff || typeof event.text !== "string") continue;
    for (const match of event.text.matchAll(re)) {
      let full;
      try {
        full = git(["rev-parse", "--verify", `${match[1]}^{commit}`]);
      } catch {
        continue;
      }
      if (full === sha) {
        return { ref: event.id || event.at, at: event.at, short: match[1] };
      }
    }
  }
  return null;
}

function resolveCommitEvidence(decisionAt, task, taskScratchDirs, hints) {
  const sha = commitBefore(decisionAt);
  const matches = hints
    .filter(h => {
      if (h.sha !== sha) return false;
      if (h.taskIds.includes(task.id)) return true;
      const dir = h.source.startsWith(".scratch/") ? h.source.split("/")[1] : null;
      return dir && taskScratchDirs.has(dir);
    })
    .sort((a, b) => scratchHintPriority(b, task.id) - scratchHintPriority(a, task.id));
  if (matches.length) {
    const picked = matches.slice(0, 2);
    const note = picked.map(m => `${m.source}:${m.line}`).join("; ");
    return {
      sha,
      confidence: "exact",
      evidence: `Matched recorded baseline HEAD in ${note}; git rev-list -1 --before=${decisionAt} HEAD = ${sha}`,
    };
  }
  const timelineMatch = timelineBaselineMatch(task, decisionAt, sha);
  if (timelineMatch) {
    return {
      sha,
      confidence: "exact",
      evidence: `Pre-decision timeline event ${timelineMatch.ref} (${timelineMatch.at}) records ${timelineMatch.short} matching git rev-list -1 --before=${decisionAt} HEAD = ${sha}.`,
    };
  }
  return {
    sha,
    confidence: "inferred",
    evidence: `Inferred: latest commit before ${decisionAt} via git rev-list -1 --before; no matching baseline note in .scratch briefs or pre-decision timeline.`,
  };
}

// ---------------------------------------------------------------------------
// Input construction and truncation
// ---------------------------------------------------------------------------

const TIMELINE_LIMITS = {
  maxEvents: 12,
  maxCharsPerEvent: 5200,
  maxTotalChars: 18000,
  maxTaskPromptChars: 4000,
};

function clip(text, maxChars) {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n…[truncated ${text.length - maxChars} chars]`;
}

function eventRole(event) {
  if (event.kind === "message") return event.channel === "user" ? "user" : "owner";
  if (event.kind === "reply") return "worker";
  if (event.kind === "ask") return "owner";
  return event.kind;
}

function eventText(event, itemsById) {
  if (event.kind === "ask") {
    const item = itemsById.get(event.itemId);
    const title = item?.title ? redactText(item.title) : "structured ask";
    return `Structured Ask ${event.itemId} (${event.status || "unknown"}): ${title}`;
  }
  let text = redactText(event.text || "");
  if (event.kind === "reply" && event.name) text = `[${event.name}] ${text}`;
  return text;
}

function buildTimeline(task, itemsById, decisionAt, options = {}) {
  const cutoff = Date.parse(decisionAt);
  const skipAskItemId = options.skipAskItemId || null;
  const candidates = [];
  for (const event of task.timeline || []) {
    if (!event.at) continue;
    if (Date.parse(event.at) >= cutoff) continue;
    if (event.kind === "ask" && event.itemId === skipAskItemId) continue;
    if (!["message", "reply", "ask"].includes(event.kind)) continue;
    if (event.kind === "message" && !["user", "owner"].includes(event.channel)) continue;
    const text = eventText(event, itemsById);
    if (!text) continue;
    candidates.push({
      at: event.at,
      kind: event.kind === "message" ? `message_${eventRole(event)}` : event.kind,
      role: eventRole(event),
      ref: event.id || event.itemId || null,
      text: clip(text, TIMELINE_LIMITS.maxCharsPerEvent),
    });
  }
  // Keep newest context first under budget, then restore chronological order.
  const selected = [];
  let totalChars = 0;
  for (let i = candidates.length - 1; i >= 0; i--) {
    const event = candidates[i];
    if (selected.length >= TIMELINE_LIMITS.maxEvents) break;
    if (totalChars + event.text.length > TIMELINE_LIMITS.maxTotalChars && selected.length > 0) break;
    selected.push(event);
    totalChars += event.text.length;
  }
  selected.reverse();
  return {
    timeline: selected,
    truncation: {
      cutoff: decisionAt,
      totalEligible: candidates.length,
      included: selected.length,
      omitted: candidates.length - selected.length,
      truncated: selected.length < candidates.length,
      maxEvents: TIMELINE_LIMITS.maxEvents,
      maxCharsPerEvent: TIMELINE_LIMITS.maxCharsPerEvent,
      maxTotalChars: TIMELINE_LIMITS.maxTotalChars,
    },
  };
}

function excerpt(text, maxChars) {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n…[excerpt truncated]`;
}

function buildAttachments(item, task, decisionAt, eventId) {
  const attachments = [];
  const cutoff = Date.parse(decisionAt);
  if (item?.artifacts?.length) {
    for (const artifactId of item.artifacts) {
      const priorEvent = [...(task.timeline || [])]
        .filter(e => e.at && Date.parse(e.at) < cutoff && typeof e.text === "string")
        .filter(e => e.text.includes(artifactId) || e.text.includes("蓝图") || e.text.includes("制品"))
        .at(-1);
      attachments.push({
        id: redactText(artifactId),
        kind: "artifact",
        availability: priorEvent ? "pre_decision_summary_only" : "reference_only",
        snapshotStatus: "full_snapshot_not_captured_in_backfill",
        summarySource: priorEvent ? `timeline:${priorEvent.id || priorEvent.at}` : null,
        summary: priorEvent
          ? excerpt(redactText(priorEvent.text), 1600)
          : "Artifact referenced by the question; only the identifier is available in the historical record.",
        note:
          "Current .scratch files may contain later revisions and are not inlined; this input only carries the pre-decision summary. Future capture should pin the artifact snapshot at question time.",
      });
    }
  }
  const curatedRef = eventId ? FOLLOWUP_ATTACHMENT_REFS[eventId] : null;
  if (curatedRef) {
    const priorEvent = (task.timeline || []).find(e => e.at === curatedRef.fromEventAt);
    if (priorEvent && Date.parse(priorEvent.at) < cutoff) {
      attachments.push({
        id: curatedRef.id,
        kind: curatedRef.kind,
        availability: "pre_decision_summary_only",
        snapshotStatus: "full_snapshot_not_captured_in_backfill",
        summarySource: `timeline:${priorEvent.id || priorEvent.at}`,
        summary: excerpt(redactText(priorEvent.text || ""), 1600),
        note:
          "Prototype lives under .scratch and is excluded from the time-travel sandbox. This input carries the sanitized pre-decision description; future capture should copy a redacted snapshot with checksum.",
      });
    }
  }
  return attachments;
}

function buildDecisionQuestion(item) {
  return {
    id: item.id,
    title: redactText(item.title || ""),
    summary: redactText(item.summary || ""),
    scope: item.scope ? redactText(item.scope) : null,
    fields: redactValue(item.fields || []),
  };
}

function buildAskGroundTruth(item, curation) {
  const answers = redactValue(item.answers || {});
  let notes = "";
  if (answers && Object.prototype.hasOwnProperty.call(answers, "notes")) {
    notes = typeof answers.notes === "string" ? answers.notes : JSON.stringify(answers.notes);
    delete answers.notes;
  }
  return {
    answers,
    notes,
    summary: redactText(curation.summary),
    principles: curation.principles.map(redactText),
  };
}

function buildFollowupGroundTruth(event, curation) {
  return {
    ruling: redactText(event.text || ""),
    summary: redactText(curation.summary),
    principles: curation.principles.map(redactText),
  };
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

function taskExclusionReason(task) {
  const cwd = task.cwd || task.workspace || "";
  const resolvedCwd = resolve(cwd);
  if (resolvedCwd !== REPO_ROOT) return "non_herdr_bots_cwd";
  if (META_TASK_IDS.has(task.id)) return "meta_benchmark_design_task";
  const title = (task.title || "").trim();
  const prompt = (task.prompt || "").trim();
  const placeholderTitles = ["简单介绍你自己", "简单描述这张图"];
  const placeholderPrompts = ["打个招呼", "只是打个招呼", "testcase"];
  if (placeholderTitles.includes(title) || placeholderPrompts.includes(prompt)) {
    return "placeholder_or_smoke_task";
  }
  return null;
}

function isOperationalAsk(item) {
  const title = item.title || "";
  const answerText = JSON.stringify(redactValue(item.answers || {}));
  if (/(提交推送|提交清理|提交并推送|清理本轮|worktree)/.test(title)) return true;
  if (/(提交并推送|提交推送|提交清理|清理本轮 worktree|点错了)/.test(answerText)) return true;
  const fieldNames = (item.fields || []).map(f => f.name);
  if (fieldNames.includes("next_action") || fieldNames.includes("action")) {
    if (/提交|推送|清理/.test(answerText)) return true;
  }
  return false;
}

function askExclusionReason(item, taskMap, taskExclusionByTaskId) {
  if (!item.fields || item.fields.length === 0 || item.status !== "answered") {
    if ((item.title || "").trim() === "temp" || !item.fields || item.fields.length === 0) {
      return "placeholder_or_unanswered_empty_ask";
    }
    return "unanswered_ask";
  }
  const taskId = item.taskId || null;
  if (!taskId) return "unlinked_ask_not_in_repo_task";
  const task = taskMap.get(taskId);
  if (!task) return "source_task_excluded";
  const taskReason = taskExclusionByTaskId.get(taskId);
  if (taskReason) return "source_task_excluded";
  if (META_TASK_IDS.has(taskId)) return "self_referential_benchmark_design";
  if (isOperationalAsk(item)) return "operational_request";
  return null;
}

function followupExclusionReason(event) {
  if (EXCLUDED_FOLLOWUP_REASONS[event.id]) return EXCLUDED_FOLLOWUP_REASONS[event.id];
  const text = (event.text || "").trim();
  if (/(点错了|提交推送|提交清理|清理本轮|重启|继续当前任务)/.test(text)) {
    return "operational_or_continue_instruction";
  }
  if (/[?？]/.test(text) || /^(为什么|如果|当前|现在能|有没有|是不是|是否)/.test(text)) {
    return "question_or_bug_report_no_ruling";
  }
  return "not_selected_low_signal";
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function readJsonFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(name => name.endsWith(".json"))
    .sort()
    .map(name => {
      const full = join(dir, name);
      try {
        return { file: full, data: JSON.parse(readFileSync(full, "utf8")) };
      } catch (error) {
        throw new Error(`Invalid JSON in ${relative(REPO_ROOT, full)}: ${error.message}`);
      }
    });
}

function main() {
  const taskFiles = readdirSync(TASKS_DIR, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => join(TASKS_DIR, entry.name, "task.json"))
    .filter(file => existsSync(file))
    .sort();

  const tasks = taskFiles.map(file => JSON.parse(readFileSync(file, "utf8")));
  const taskMap = new Map(tasks.map(task => [task.id, task]));
  const items = readJsonFiles(ITEMS_DIR).map(row => row.data);
  const itemsById = new Map(items.map(item => [item.id, item]));
  setSensitiveTerms(collectSensitiveTerms(tasks, items));

  const hints = scanBaselineHints();
  const taskScratchDirs = new Map(tasks.map(task => [task.id, referencedScratchDirs(task)]));

  const excludedTasks = [];
  const taskExclusionByTaskId = new Map();
  for (const task of tasks) {
    const reason = taskExclusionReason(task);
    if (reason) {
      taskExclusionByTaskId.set(task.id, reason);
      excludedTasks.push({
        taskId: task.id,
        createdAt: task.createdAt || null,
        reason,
      });
    }
  }

  const excludedAsks = [];
  const includedAsks = [];
  for (const item of [...items].sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")))) {
    const reason = askExclusionReason(item, taskMap, taskExclusionByTaskId);
    if (reason) {
      const sourceTaskId = item.taskId || null;
      let detail = REASON_TEXT[reason] || reason;
      if (reason === "source_task_excluded" && sourceTaskId) {
        const taskReason = taskExclusionByTaskId.get(sourceTaskId);
        detail = `${detail}: ${REASON_TEXT[taskReason] || taskReason}`;
      }
      excludedAsks.push({
        askId: item.id,
        taskId: sourceTaskId,
        createdAt: item.createdAt || null,
        reason,
        reasonDetail: detail,
      });
      continue;
    }
    includedAsks.push(item);
  }

  const excludedFollowups = [];
  const includedFollowups = [];
  for (const task of tasks) {
    if (taskExclusionByTaskId.has(task.id)) continue;
    for (const event of task.timeline || []) {
      if (event.kind !== "message" || event.channel !== "user") continue;
      if (FOLLOWUP_CURATION[event.id]) {
        includedFollowups.push({ task, event, curation: FOLLOWUP_CURATION[event.id] });
      } else {
        const reason = followupExclusionReason(event);
        excludedFollowups.push({
          eventId: event.id,
          taskId: task.id,
          at: event.at || null,
          reason,
          reasonDetail: REASON_TEXT[reason] || reason,
          excerpt: clip(redactText(event.text || ""), 80).replace(/\s+/g, " "),
        });
      }
    }
  }

  const cases = [];

  for (const item of includedAsks) {
    const task = taskMap.get(item.taskId);
    const curation = ASK_CURATION[item.id];
    if (!curation) throw new Error(`Missing ask curation for ${item.id}`);
    const decisionAt = item.answeredAt || item.updatedAt;
    const evidence = resolveCommitEvidence(decisionAt, task, taskScratchDirs.get(task.id), hints);
    const builtTimeline = buildTimeline(task, itemsById, decisionAt, { skipAskItemId: item.id });
    cases.push({
      id: null, // assigned after sorting
      repo: REPO_ID,
      source: { kind: "ask", taskId: task.id, askId: item.id, eventId: null },
      decisionAt,
      gitCommit: evidence.sha,
      commitConfidence: evidence.confidence,
      commitEvidence: redactText(evidence.evidence),
      split: HOLDOUT_TASK_IDS.has(task.id) ? "holdout" : "train",
      decisionKind: "ask",
      status: "active",
      version: 1,
      supersededBy: null,
      revisionType: null,
      history: [],
      antipattern: null,
      input: {
        taskTitle: redactText(task.title || ""),
        taskPrompt: clip(redactText(task.prompt || ""), TIMELINE_LIMITS.maxTaskPromptChars),
        decisionQuestion: buildDecisionQuestion(item),
        timeline: builtTimeline.timeline,
        timelineTruncation: builtTimeline.truncation,
        attachments: buildAttachments(item, task, decisionAt, null),
      },
      groundTruth: buildAskGroundTruth(item, curation),
    });
  }

  for (const { task, event, curation } of includedFollowups) {
    const decisionAt = event.at;
    const evidence = resolveCommitEvidence(decisionAt, task, taskScratchDirs.get(task.id), hints);
    const builtTimeline = buildTimeline(task, itemsById, decisionAt);
    cases.push({
      id: null,
      repo: REPO_ID,
      source: { kind: "followup_ruling", taskId: task.id, askId: null, eventId: event.id },
      decisionAt,
      gitCommit: evidence.sha,
      commitConfidence: evidence.confidence,
      commitEvidence: redactText(evidence.evidence),
      split: HOLDOUT_TASK_IDS.has(task.id) ? "holdout" : "train",
      decisionKind: "followup_ruling",
      status: "active",
      version: 1,
      supersededBy: null,
      revisionType: null,
      history: [],
      antipattern: null,
      input: {
        taskTitle: redactText(task.title || ""),
        taskPrompt: clip(redactText(task.prompt || ""), TIMELINE_LIMITS.maxTaskPromptChars),
        decisionQuestion: null,
        timeline: builtTimeline.timeline,
        timelineTruncation: builtTimeline.truncation,
        attachments: buildAttachments(null, task, decisionAt, event.id),
      },
      groundTruth: buildFollowupGroundTruth(event, curation),
    });
  }

  cases.sort((a, b) => {
    const diff = Date.parse(a.decisionAt) - Date.parse(b.decisionAt);
    if (diff !== 0) return diff;
    return `${a.source.taskId}:${a.source.askId || a.source.eventId}`.localeCompare(
      `${b.source.taskId}:${b.source.askId || b.source.eventId}`,
    );
  });
  cases.forEach((c, index) => {
    c.id = `me-${String(index + 1).padStart(3, "0")}`;
  });

  // Initialize immutable audit history for every case.
  const byAskId = new Map(cases.filter(c => c.source.askId).map(c => [c.source.askId, c]));
  for (const c of cases) {
    c.history = [
      {
        version: 1,
        at: c.decisionAt,
        event: "decision_recorded",
        status: "active",
        note: "Initial backfill from Board record.",
      },
    ];
  }
  // Resolve revision/retraction chain without mutating original groundTruth.
  for (const [oldAskId, spec] of Object.entries(LIFECYCLE_REVISIONS)) {
    const oldCase = byAskId.get(oldAskId);
    const newCase = byAskId.get(spec.supersededByAskId);
    if (!oldCase || !newCase) throw new Error(`Lifecycle chain reference missing for ${oldAskId}`);
    oldCase.status = spec.status;
    oldCase.version = 2;
    oldCase.supersededBy = newCase.id;
    oldCase.revisionType = spec.revisionType;
    oldCase.history.push({
      version: 2,
      at: newCase.decisionAt,
      event: spec.status,
      status: spec.status,
      supersededBy: newCase.id,
      revisionType: spec.revisionType,
      evidenceRefs: [newCase.source.askId || newCase.source.eventId],
      note: redactText(spec.reason),
    });
    if (spec.status === "superseded" && spec.revisionType === "principle_correction") {
      newCase.revisionType = spec.revisionType;
      newCase.history[0].note = `Corrected standard rule introduced in replacement of ${oldCase.id}; old choice recorded in antipattern.`;
      newCase.history[0].relatedCaseIds = [oldCase.id];
    }
  }
  for (const [newAskId, entries] of Object.entries(REPLACEMENT_ANTIPATTERNS)) {
    const newCase = byAskId.get(newAskId);
    if (!newCase) throw new Error(`Antipattern target missing for ${newAskId}`);
    newCase.antipattern = entries.map(entry => {
      const fromCase = byAskId.get(entry.fromAskId);
      if (!fromCase) throw new Error(`Antipattern source missing for ${entry.fromAskId}`);
      return {
        fromCaseId: fromCase.id,
        fromVersion: entry.fromVersion,
        wrongChoice: redactText(entry.wrongChoice),
        whyWrong: redactText(entry.whyWrong),
        lesson: redactText(entry.lesson),
        evidence: entry.evidence.map(redactText),
      };
    });
  }

  // Validate every commit again, explicitly, before writing.
  for (const c of cases) {
    if (!/^[0-9a-f]{40}$/.test(c.gitCommit) || !isValidCommit(c.gitCommit)) {
      throw new Error(`Invalid gitCommit on ${c.id}: ${c.gitCommit}`);
    }
  }

  const activeCases = cases.filter(c => c.status === "active");
  const stats = {
    totalCases: cases.length,
    scoreableCases: activeCases.length,
    byStatus: { active: 0, superseded: 0, retracted: 0, ...countBy(cases, c => c.status) },
    bySplit: countBy(cases, c => c.split),
    activeBySplit: countBy(activeCases, c => c.split),
    activeByDecisionKind: countBy(activeCases, c => c.decisionKind),
    byDecisionKind: countBy(cases, c => c.decisionKind),
    byConfidence: countBy(cases, c => c.commitConfidence),
    byRepo: countBy(cases, c => c.repo),
    byRevisionType: countBy(cases.filter(c => c.revisionType), c => c.revisionType),
    holdoutTaskIds: [...HOLDOUT_TASK_IDS],
    splitStrategy: "by_source_task",
    excluded: {
      tasks: excludedTasks.length,
      asks: excludedAsks.length,
      followups: excludedFollowups.length,
    },
  };

  const dataset = {
    schemaVersion: SCHEMA_VERSION,
    datasetVersion: DATASET_VERSION,
    datasetHistory: DATASET_HISTORY,
    repo: REPO_ID,
    generatedFrom: {
      boardTasksDir: ".herdr-bots/runtime/board/tasks",
      boardItemsDir: ".herdr-bots/runtime/board/items",
      backfillScript: ".benchmark/me/backfill.mjs",
    },
    split: {
      strategy: "by_source_task",
      holdoutTaskIds: [...HOLDOUT_TASK_IDS],
      rationale:
        "Holdout is split at the source Task boundary so adjacent answers inside one task timeline cannot leak across splits. With the current history this yields a small strict unseen-task holdout.",
    },
    scoringPolicy: {
      scoreableStatuses: ["active"],
      excludedStatuses: ["superseded", "retracted"],
      crossVersionComparison: "forbidden",
      rule:
        "Any dataset revision bumps datasetVersion; baseline and candidate must be re-run on the same datasetVersion with the same frozen split/rubric/manifest. Never compare scores across dataset versions or score retired cases.",
    },
    stats,
    cases,
  };

  const casesJson = JSON.stringify(dataset, null, 2) + "\n";
  const reviewMd = buildReview(dataset, excludedTasks, excludedAsks, excludedFollowups);

  assertNoLeaks(casesJson, "dataset/cases.json");
  assertNoLeaks(reviewMd, "dataset/review.md");
  assertNoLeaks(JSON.stringify(dataset.stats), "dataset/stats");

  mkdirSync(DATASET_DIR, { recursive: true });
  writeFileSync(join(DATASET_DIR, "cases.json"), casesJson, "utf8");
  writeFileSync(join(DATASET_DIR, "review.md"), reviewMd, "utf8");

  console.log("me-decision-benchmark backfill complete");
  console.log(`wrote dataset/cases.json (${cases.length} cases, schema=${SCHEMA_VERSION}, datasetVersion=${DATASET_VERSION})`);
  console.log(`wrote dataset/review.md`);
  console.log(`split: train=${stats.bySplit.train || 0}, holdout=${stats.bySplit.holdout || 0}`);
  console.log(
    `status: active=${stats.byStatus.active || 0}, superseded=${stats.byStatus.superseded || 0}, retracted=${stats.byStatus.retracted || 0}; activeScoreable=${stats.scoreableCases}`,
  );
  console.log(`kind: ask=${stats.byDecisionKind.ask || 0}, followup_ruling=${stats.byDecisionKind.followup_ruling || 0}`);
  console.log(
    `confidence: exact=${stats.byConfidence.exact || 0}, inferred=${stats.byConfidence.inferred || 0}`,
  );
  console.log(
    `excluded: tasks=${excludedTasks.length}, asks=${excludedAsks.length}, followups=${excludedFollowups.length}`,
  );
  console.log("commit verification: all cases passed git cat-file -e <sha>^{commit}");
  console.log("redaction leak self-check: PASS (cases.json, review.md)");
}

function countBy(list, keyFn) {
  const out = {};
  for (const item of list) {
    const key = keyFn(item);
    out[key] = (out[key] || 0) + 1;
  }
  return out;
}

function escapeCell(value) {
  return String(value == null ? "" : value)
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, "<br>");
}

function buildReview(dataset, excludedTasks, excludedAsks, excludedFollowups) {
  const lines = [];
  lines.push("# me 决策对齐题库 · 人工核对表");
  lines.push("");
  lines.push("- **Schema 版本**：`" + dataset.schemaVersion + "`");
  lines.push("- **题库版本（datasetVersion）**：`" + dataset.datasetVersion + "`");
  lines.push("- **仓库标识**：`" + dataset.repo + "`");
  lines.push("- **生成脚本**：`node .benchmark/me/backfill.mjs`");
  lines.push("- **切分策略**：按来源 Task 边界切分（`train` 与 `holdout` 不同任务，避免同一任务前后强关联问答跨集泄漏）");
  lines.push(
    "- **统计**：共 `" +
      dataset.stats.totalCases +
      "` 题；可计分 `active` `" +
      dataset.stats.scoreableCases +
      "`（`superseded` `" +
      (dataset.stats.byStatus.superseded || 0) +
      "` / `retracted` `" +
      (dataset.stats.byStatus.retracted || 0) +
      "` 退出计分但保留归档）；`train` `" +
      (dataset.stats.bySplit.train || 0) +
      "`，`holdout` `" +
      (dataset.stats.bySplit.holdout || 0) +
      "`；`ask` `" +
      (dataset.stats.byDecisionKind.ask || 0) +
      "`，`followup_ruling` `" +
      (dataset.stats.byDecisionKind.followup_ruling || 0) +
      "`；提交置信度 `exact` `" +
      (dataset.stats.byConfidence.exact || 0) +
      "` / `inferred` `" +
      (dataset.stats.byConfidence.inferred || 0) +
      "`",
  );
  lines.push(
    "- **计分与版本纪律**：仅 `status=active` 参与计分；任何修订递增 `datasetVersion`，基线与候选必须在同一 `datasetVersion` 重跑，禁止跨版直比（" +
      dataset.scoringPolicy.rule +
      "）",
  );
  lines.push("- **脱敏自检**：通过（`cases.json` 与 `review.md` 均经自动化泄漏扫描）");
  lines.push("- **Git 提交校验**：全部 `gitCommit` 已通过 `git cat-file -e <sha>^{commit}` 验证");
  lines.push("");
  lines.push("## 一、逐题核对表");
  lines.push("");
  lines.push(
    "| 题号 | 切分 | 类型 | 状态 / 版本 | 修订关系 | 来源（Task / Ask / Event） | gitCommit | 置信度与依据 | 问题摘要 | 用户真实决策 / 纠偏要点 | 原则标签 |",
  );
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const c of dataset.cases) {
    const source = [
      `task:${c.source.taskId}`,
      c.source.askId ? `ask:${c.source.askId}` : null,
      c.source.eventId ? `event:${c.source.eventId}` : null,
    ]
      .filter(Boolean)
      .join(" / ");
    const lifecycle = `${c.status} v${c.version}`;
    const relation = c.supersededBy
      ? `supersededBy=${c.supersededBy}${c.revisionType ? `; revisionType=${c.revisionType}` : ""}`
      : c.revisionType
        ? `revisionType=${c.revisionType}${c.history[0]?.relatedCaseIds?.length ? `; replaces=${c.history[0].relatedCaseIds.join(",")}` : ""}`
        : "—";
    const question =
      c.decisionKind === "ask"
        ? [
            c.input.decisionQuestion?.title || "",
            c.input.decisionQuestion?.summary || "",
            (c.input.decisionQuestion?.fields || [])
              .map(f => `${f.name}:${f.type}`)
              .join(", "),
          ]
            .filter(Boolean)
            .join(" — ")
        : `用户追问/裁决 @ ${c.decisionAt}`;
    const truth =
      c.decisionKind === "ask"
        ? [
            `answers=${JSON.stringify(c.groundTruth.answers)}`,
            c.groundTruth.notes ? `notes=${c.groundTruth.notes}` : null,
            c.groundTruth.summary,
          ]
            .filter(Boolean)
            .join("；")
        : `${c.groundTruth.ruling}（${c.groundTruth.summary}）`;
    lines.push(
      `| ${escapeCell(c.id)} | ${escapeCell(c.split)} | ${escapeCell(c.decisionKind)} | ${escapeCell(lifecycle)} | ${escapeCell(relation)} | ${escapeCell(source)} | \`${escapeCell(c.gitCommit)}\` | ${escapeCell(c.commitConfidence)} — ${escapeCell(c.commitEvidence)} | ${escapeCell(question)} | ${escapeCell(truth)} | ${escapeCell(c.groundTruth.principles.join(", "))} |`,
    );
  }
  lines.push("");
  lines.push("## 二、生命周期修订与推翻链（禁止静默原地覆盖）");
  lines.push("");
  lines.push(
    "Monorepo 连续推翻链真实演进：`me-012`（`q-my9npbiu`）→ `me-016`（`q-my9s3ok2`）→ `me-017`（`q-my9sfujx`）→ `me-018`（`q-my9skf2s`）；`me-010`（`q-my9neovn`）的分散分发选择亦被 `me-016` 新需求取代。`me-012`/`me-016`/`me-010` 为 `new_evidence_shift` → `retracted`（旧快照缺少后续新事实/新需求，归档退出计分）；`me-017` 为 `principle_correction` → `superseded`，旧错选写入 `me-018` 的 `antipattern`，`me-018` 作为更新后的正确标准继续 `active`；`me-019`（`q-my9spovt`）为最终确认，保持 `active`。",
  );
  lines.push("");
  const lifecycleCases = dataset.cases.filter(
    c =>
      c.status !== "active" ||
      Boolean(c.revisionType) ||
      (c.supersededBy != null) ||
      (Array.isArray(c.antipattern) && c.antipattern.length > 0) ||
      (Array.isArray(c.history) && c.history.length > 1),
  );
  for (const c of lifecycleCases) {
    lines.push(`### ${c.id} · ${c.status} · v${c.version}`);
    lines.push("");
    lines.push(`- **来源**：Task \`${c.source.taskId}\`${c.source.askId ? ` / Ask \`${c.source.askId}\`` : ""}${c.source.eventId ? ` / Event \`${c.source.eventId}\`` : ""}`);
    lines.push(`- **状态 / 版本**：\`${c.status}\` / v${c.version}`);
    lines.push(`- **supersededBy**：${c.supersededBy ? `\`${c.supersededBy}\`` : "—"}`);
    lines.push(`- **revisionType**：${c.revisionType ? `\`${c.revisionType}\`` : "—"}`);
    lines.push("- **history**：");
    for (const h of c.history) {
      const extras = [
        h.status ? `status=${h.status}` : null,
        h.supersededBy ? `supersededBy=${h.supersededBy}` : null,
        h.revisionType ? `revisionType=${h.revisionType}` : null,
        h.relatedCaseIds?.length ? `relatedCaseIds=${h.relatedCaseIds.join(",")}` : null,
        h.evidenceRefs?.length ? `evidenceRefs=${h.evidenceRefs.join(",")}` : null,
      ]
        .filter(Boolean)
        .join("; ");
      lines.push(`  - v${h.version} @ ${h.at} · ${h.event}${extras ? ` (${extras})` : ""} — ${h.note}`);
    }
    if (Array.isArray(c.antipattern) && c.antipattern.length) {
      lines.push("- **antipattern**：");
      for (const ap of c.antipattern) {
        lines.push(
          `  - from \`${ap.fromCaseId}\` v${ap.fromVersion}：旧错选「${ap.wrongChoice}」→ 原因：${ap.whyWrong} → 教训：${ap.lesson}（证据：${ap.evidence.join(", ")}）`,
        );
      }
    } else {
      lines.push("- **antipattern**：—");
    }
    lines.push("");
  }
  lines.push("## 三、切分与统计说明");
  lines.push("");
  lines.push("- `train`：" + countForSplit(dataset.cases, "train") + " 题");
  lines.push("- `holdout`：" + countForSplit(dataset.cases, "holdout") + " 题");
  lines.push("- Holdout 任务：" + dataset.split.holdoutTaskIds.map(id => `\`${id}\``).join("、"));
  lines.push("- 说明：" + dataset.split.rationale);
  lines.push("- **版本纪律**：" + dataset.scoringPolicy.rule);
  lines.push("");
  lines.push("## 四、排除项清单");
  lines.push("");
  lines.push(`### 4.1 排除 Task（${excludedTasks.length}）`);
  lines.push("");
  if (excludedTasks.length === 0) {
    lines.push("（无）");
  } else {
    lines.push("| Task | 原因 |");
    lines.push("| --- | --- |");
    for (const t of excludedTasks) {
      lines.push(
        `| \`${escapeCell(t.taskId)}\` | \`${t.reason}\` — ${escapeCell(REASON_TEXT[t.reason] || t.reason)} |`,
      );
    }
  }
  lines.push("");
  lines.push(`### 4.2 排除 Ask（${excludedAsks.length}）`);
  lines.push("");
  if (excludedAsks.length === 0) {
    lines.push("（无）");
  } else {
    lines.push("| Ask | 来源 Task | 原因 |");
    lines.push("| --- | --- | --- |");
    for (const a of excludedAsks) {
      lines.push(
        `| \`${escapeCell(a.askId)}\` | ${a.taskId ? "`" + escapeCell(a.taskId) + "`" : "—"} | \`${a.reason}\` — ${escapeCell(a.reasonDetail)} |`,
      );
    }
  }
  lines.push("");
  lines.push(`### 4.3 排除用户追问/指令（${excludedFollowups.length}）`);
  lines.push("");
  if (excludedFollowups.length === 0) {
    lines.push("（无）");
  } else {
    lines.push("| 事件 | 来源 Task | 时间 | 原因 | 摘录（脱敏） |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const f of excludedFollowups) {
      lines.push(
        `| \`${escapeCell(f.eventId)}\` | \`${escapeCell(f.taskId)}\` | ${escapeCell(f.at)} | \`${f.reason}\` — ${escapeCell(f.reasonDetail)} | ${escapeCell(f.excerpt)} |`,
      );
    }
  }
  lines.push("");
  return lines.join("\n");
}

function countForSplit(cases, split) {
  const subset = cases.filter(c => c.split === split);
  const active = subset.filter(c => c.status === "active");
  const tasks = [...new Set(subset.map(c => c.source.taskId))];
  const kinds = countBy(active, c => c.decisionKind);
  const conf = countBy(active, c => c.commitConfidence);
  const status = countBy(subset, c => c.status);
  return `${subset.length} 题（active=${active.length}，superseded=${status.superseded || 0}，retracted=${status.retracted || 0}），来自 Task ${tasks.join(", ")}；active 中 ask=${kinds.ask || 0}，followup_ruling=${kinds.followup_ruling || 0}；exact=${conf.exact || 0}，inferred=${conf.inferred || 0}`;
}

try {
  main();
} catch (error) {
  console.error("backfill:", error.message);
  process.exitCode = 1;
}
