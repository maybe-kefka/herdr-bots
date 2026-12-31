import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { HcRpcError } from "@herdr-bots/hc";
import { hcGetTerminal, hcLocalTerminals, hcRunAsync, parseHcCliResult } from "@herdr-bots/hc/cli";
import type { BoardTerminalSnapshot, BoardTerminalView } from "@herdr-bots/protocol/terminal-types";
import { isRecord } from "@herdr-bots/protocol";
import type { TraceSnapshot } from "@herdr-bots/collab/evidence";
import { createTaskReconciler } from "@herdr-bots/collab/task-reconciliation";
import { boardTraceNode as traceNode } from "../runner/task-ports.js";
import { isTaskTerminalOutputVisible, type TaskTraceNode } from "@herdr-bots/protocol/tasks";
import { nowIso } from "./http.js";
import { buildTerminalView } from "./terminal-view.js";
import { BoardServerCore } from "./core.js";

const ANSI_PATTERN = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

async function readTerminalFailureExcerpt(terminalId: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<string> {
  const res = await hcRunAsync(["read", terminalId, "--lines", "12"], { env, timeout: 1200, signal });
  if (res.error || res.status !== 0) return "";
  let raw = res.stdout ?? "";
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && typeof parsed.text === "string") raw = parsed.text;
  } catch { /* plain text */ }
  const cleaned = raw
    .replace(ANSI_PATTERN, "")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .slice(-4)
    .join(" | ");
  return cleaned.length > 360 ? `${cleaned.slice(0, 357)}...` : cleaned;
}

function formatTerminalFailureMessage(
  terminalId: string,
  view: BoardTerminalView,
  excerpt: string,
): string {
  const reasons: string[] = [];
  if (view.labels.delivery === "failed") reasons.push("投递失败 (delivery=failed)");
  if (view.exitCode !== null && view.exitCode !== 0) reasons.push(`退出码 ${view.exitCode}`);
  const summary = reasons.length > 0 ? reasons.join("，") : "终端异常退出";
  return excerpt
    ? `Owner 终端 ${terminalId} 启动失败（${summary}）：${excerpt}`
    : `Owner 终端 ${terminalId} 启动失败（${summary}）`;
}

// 看板终端快照刷新与 hc 事件流观察。
export abstract class BoardServerTerminalState extends BoardServerCore {
  private readonly taskReconciler = createTaskReconciler();

  protected abstract terminalGetViaClient(id: string): Promise<Record<string, unknown> | null>;

  // A filtered list can omit a live terminal. Require an explicit exit or not_found.
  private async confirmWorkerExit(id: string): Promise<boolean> {
    if (this.unifiedMode) {
      try {
        const terminal = await this.terminalGetViaClient(id);
        return terminal?.address === id && terminal.state === "finished";
      } catch (error) {
        return error instanceof HcRpcError && error.kind === "not_found";
      }
    }
    const output = await hcRunAsync(["get", id, "--json"], { env: this.env, signal: this.scanController.signal, timeout: 2000 });
    const { result, errorKind } = parseHcCliResult(output);
    return errorKind === "not_found" || (isRecord(result) && result.address === id && result.state === "finished");
  }

  protected finalizeTerminalSnapshot(options: {
    available: boolean;
    views: BoardTerminalView[];
    eventsFlag: boolean;
    trace: TraceSnapshot;
  }): BoardTerminalSnapshot {
    const { available, views, eventsFlag, trace } = options;
    if (available) {
      for (const session of [...this.terminalStreams]) {
        const view = views.find(entry => entry.address === session.terminalId || entry.name === session.terminalId);
        if (view && view.cols !== null && view.rows !== null) session.notifySize(view.cols, view.rows);
      }
    }
    const next: BoardTerminalSnapshot = {
      available,
      terminals: views,
      hostHome: this.home,
      events: eventsFlag,
      updatedAt: nowIso(),
    };
    const signature = JSON.stringify({
      available: next.available,
      events: next.events,
      terminals: next.terminals,
    });
    this.terminalSnapshot = next;
    if (signature !== this.lastTerminalSignature) {
      this.lastTerminalSignature = signature;
      this.broadcastTerminals();
    }
    if (available && (!this.unifiedMode || this.unifiedSubscribed)) {
      void this.taskReconciler.sync({
        trace,
        home: this.home, terminals: views, signal: this.scanController.signal,
        isCurrent: () => this.terminalSnapshot === next,
        confirmWorkerExit: id => this.confirmWorkerExit(id),
        retry: delay => { if (this.unifiedSubscribed) this.scheduleRefresh(delay); },
        readOwnerFailureMessage: async ({ terminalId, view, owner, signal }) => {
          const excerpt = this.hcEnabled && isTaskTerminalOutputVisible(owner)
            ? await readTerminalFailureExcerpt(terminalId, this.env, signal)
            : "";
          return formatTerminalFailureMessage(terminalId, view, excerpt);
        },
      }).then(updatedTasks => {
        if (this.stopped || !updatedTasks.length) return;
        this.syncActiveWork(updatedTasks.at(-1));
      }).catch(error => console.error("[board] task terminal sync failed", error));
    }
    return this.terminalSnapshot;
  }

  protected rebuildUnifiedSnapshot(_reason?: string): BoardTerminalSnapshot {
    if (this.stopped) return this.terminalSnapshot;
    const openTargets = this.collectOpenTargets();
    const views: BoardTerminalView[] = [];
    const trace = new Map<string, TaskTraceNode>();
    for (const raw of this.liveTerminals.values()) {
      const address = String(raw.address ?? "");
      if (!address || address.includes("/")) continue;
      const view = buildTerminalView(raw, null, openTargets, this.home, this.workspaces);
      if (view.labels.kind === "board") continue;
      views.push(view);
      const node = traceNode(raw);
      if (node) trace.set(node.terminalId, node);
    }
    return this.finalizeTerminalSnapshot({ available: true, views, eventsFlag: this.unifiedSubscribed, trace });
  }

  private readonly scanController = new AbortController();
  private scanning: ReturnType<typeof hcLocalTerminals> | null = null;

  private scanTerminals() {
    this.scanning ??= hcLocalTerminals({ env: this.env, signal: this.scanController.signal })
      .finally(() => { this.scanning = null; });
    return this.scanning;
  }

  protected async stopTerminalScan(): Promise<void> {
    this.scanController.abort();
    await this.scanning;
  }

  protected async collectLivenessTerminals() {
    if (this.unifiedMode && this.unifiedSubscribed) return [...this.liveTerminals.values()];
    const entries = await this.scanTerminals();
    return entries?.map(({ raw, detail }) => detail ?? raw) ?? [];
  }

  protected async refreshInBackground(): Promise<void> {
    if (this.stopped) return;
    if (this.unifiedMode || !this.hcEnabled) {
      this.refreshTerminals();
      return;
    }
    const previous = this.terminalSnapshot;
    try {
      const entries = await this.scanTerminals();
      // A manual refresh or a reconnect may have already published a newer snapshot.
      if (!this.stopped && !this.unifiedMode && previous === this.terminalSnapshot) this.publishCliSnapshot(entries);
    } catch (error) {
      console.error("[board] terminal refresh failed", error);
    }
  }

  refreshTerminals(_reason?: string): BoardTerminalSnapshot {
    if (this.stopped) return this.terminalSnapshot;
    if (this.unifiedMode) return this.rebuildUnifiedSnapshot(_reason);
    const entries = this.hcLsLocal()?.map(raw => ({
      raw, detail: hcGetTerminal(String(raw.address), { ...this.hcOptions, timeout: 2000 }),
    }));
    return this.publishCliSnapshot(entries ?? null);
  }

  private publishCliSnapshot(entries: Awaited<ReturnType<typeof hcLocalTerminals>>): BoardTerminalSnapshot {
    if (!entries) {
      return this.finalizeTerminalSnapshot({ available: false, views: [], eventsFlag: this.hcEventsAlive, trace: new Map() });
    }
    const openTargets = this.collectOpenTargets();
    const views: BoardTerminalView[] = [];
    const trace = new Map<string, TaskTraceNode | null>();
    for (const { raw, detail } of entries) {
      const view = buildTerminalView(raw, detail, openTargets, this.home, this.workspaces);
      if (view.labels.kind === "board") continue;
      views.push(view);
      if (!detail) {
        if (raw.state === "live") trace.set(view.address, null);
        continue;
      }
      const node = traceNode({ ...raw, ...detail });
      if (node) trace.set(node.terminalId, node);
    }
    return this.finalizeTerminalSnapshot({ available: true, views, eventsFlag: this.hcEventsAlive, trace });
  }

  protected activateUnifiedMode(): void {
    this.unifiedMode = true;
    this.unifiedSubscribed = true;
    if (this.poller) {
      clearInterval(this.poller);
      this.poller = null;
    }
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
      this.refreshPending = false;
    }
    if (this.hcEventsChild) {
      try { this.hcEventsChild.kill("SIGTERM"); } catch { /* already exited */ }
      this.hcEventsChild = null;
    }
    this.hcEventsAlive = false;
  }

  protected scheduleRefresh(delay = 75): void {
    if (this.refreshPending || this.stopped) return;
    this.refreshPending = true;
    this.refreshTimer = setTimeout(() => {
      this.refreshPending = false;
      this.refreshTimer = null;
      void this.refreshInBackground();
    }, delay);
    this.refreshTimer.unref?.();
  }

  protected startHcEvents(): void {
    if (this.stopped || !this.hcEnabled || !existsSync(join(this.home, ".herdr-bots"))) return;
    try {
      const child = spawn("hc", ["events", "--json"], {
        env: this.env,
        stdio: ["ignore", "pipe", "ignore"],
      });
      this.hcEventsChild = child;
      this.hcEventsAlive = true;
      child.on("error", () => {
        this.hcEventsAlive = false;
        if (this.hcEventsChild === child) this.hcEventsChild = null;
        this.scheduleRefresh();
      });
      child.on("exit", () => {
        this.hcEventsAlive = false;
        if (this.hcEventsChild === child) this.hcEventsChild = null;
        this.scheduleRefresh();
      });
      if (child.stdout) {
        const lines = createInterface({ input: child.stdout });
        lines.on("line", (line) => {
          if (!line.trim()) return;
          this.reclaimSessions();
          this.scheduleRefresh();
        });
      }
    } catch {
      this.hcEventsAlive = false;
    }
  }
}
