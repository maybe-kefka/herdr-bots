import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { hcGetTerminal } from "../hc/cli.js";
import type { BoardTerminalSnapshot, BoardTerminalView } from "../shared/terminal-types.js";
import { listTasks } from "../store/index.js";
import { nowIso } from "./http.js";
import { syncFailedTaskOwners } from "./task-terminal-sync.js";
import { buildTerminalView } from "./terminal-view.js";
import { BoardServerCore } from "./core.js";

// 看板终端快照刷新与 hc 事件流观察。
export abstract class BoardServerTerminalState extends BoardServerCore {
  protected finalizeTerminalSnapshot(available: boolean, views: BoardTerminalView[], eventsFlag: boolean): BoardTerminalSnapshot {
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
    if (available && views.length > 0) {
      const failedTasks = syncFailedTaskOwners({
        home: this.home,
        terminals: views,
        env: this.env,
        hcEnabled: this.hcEnabled,
      });
      if (failedTasks.length > 0) {
        const last = failedTasks[failedTasks.length - 1];
        this.syncActiveWork();
        this.broadcast("tasks", {
          tasks: listTasks(this.home),
          ...(last ? { task: last, taskId: last.id } : {}),
        });
      }
    }
    return this.terminalSnapshot;
  }

  protected syncBoardLinkTargets(nextTargets: Map<string, string>): void {
    let changed = nextTargets.size !== this.boardLinkTargets.size;
    if (!changed) {
      for (const [key, value] of nextTargets) {
        if (this.boardLinkTargets.get(key) !== value) { changed = true; break; }
      }
    }
    if (!changed) return;
    this.boardLinkTargets.clear();
    for (const [key, value] of nextTargets) this.boardLinkTargets.set(key, value);
    if (this.sessions.size > 0) this.publishLifecycle();
  }

  protected rebuildUnifiedSnapshot(_reason?: string): BoardTerminalSnapshot {
    if (this.stopped) return this.terminalSnapshot;
    const openTargets = this.collectOpenTargets();
    const views: BoardTerminalView[] = [];
    const nextLinkTargets = new Map<string, string>();
    for (const raw of this.liveTerminals.values()) {
      const address = String(raw.address ?? "");
      if (!address || address.includes("/")) continue;
      const view = buildTerminalView(raw, null, openTargets, this.home, this.workspaces);
      // 看板不展示单个 board 服务终端与内部 board-link 租约终端。
      if (view.labels.kind === "board-link") {
        const target = view.labels.parent_tab || view.parent;
        if (target && !target.includes("/")) {
          nextLinkTargets.set(address, target);
          if (view.name) nextLinkTargets.set(view.name, target);
        }
        continue;
      }
      if (view.labels.kind === "board") continue;
      views.push(view);
    }
    this.syncBoardLinkTargets(nextLinkTargets);
    return this.finalizeTerminalSnapshot(true, views, this.unifiedSubscribed);
  }

  refreshTerminals(_reason?: string): BoardTerminalSnapshot {
    if (this.stopped) return this.terminalSnapshot;
    if (this.unifiedMode) return this.rebuildUnifiedSnapshot(_reason);
    const rawTerminals = this.hcLsLocal();
    if (!rawTerminals) {
      return this.finalizeTerminalSnapshot(false, [], this.hcEventsAlive);
    }
    const openTargets = this.collectOpenTargets();
    const views: BoardTerminalView[] = [];
    const nextLinkTargets = new Map<string, string>();
    for (const raw of rawTerminals) {
      const address = String(raw.address ?? "");
      const detail = hcGetTerminal(address, { ...this.hcOptions, timeout: 2000 });
      const view = buildTerminalView(raw, detail, openTargets, this.home, this.workspaces);
      // 看板不展示单个 board 服务终端与内部 board-link 租约终端。
      if (view.labels.kind === "board-link") {
        const target = view.labels.parent_tab || view.parent;
        if (target && !target.includes("/")) {
          nextLinkTargets.set(address, target);
          if (view.name) nextLinkTargets.set(view.name, target);
        }
        continue;
      }
      if (view.labels.kind === "board") continue;
      views.push(view);
    }
    this.syncBoardLinkTargets(nextLinkTargets);
    return this.finalizeTerminalSnapshot(true, views, this.hcEventsAlive);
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
      this.refreshTerminals("events");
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
