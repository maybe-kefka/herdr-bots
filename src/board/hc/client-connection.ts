import { spawn, type ChildProcess } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import { createHcFrameDecoder } from "./codec.js";
import { errorFromUnknown } from "./errors.js";
import { HcFramedClientBase } from "./client-base.js";
import type { ConnectWaiter, HcEventSnapshot } from "./types.js";

// hc connect 的子进程连接、握手、关闭与重连生命周期。
export abstract class HcFramedClientConnection extends HcFramedClientBase {
  abstract subscribeEvents(params?: Record<string, unknown>): Promise<HcEventSnapshot>;

  async start(subscribeParams: Record<string, unknown> = {}): Promise<HcEventSnapshot> {
    if (this.state === "subscribed") throw new Error("HcFramedClient is already subscribed");
    this.stopped = false;
    this.state = "connecting";
    try {
      return await this.openConnection(subscribeParams);
    } catch (error) {
      this.stopped = true;
      this.state = "closed";
      this.failConnectWaiters(errorFromUnknown(error));
      await this.terminateCurrentChild({ detachWaitMs: 0 });
      throw error;
    }
  }

  protected async openConnection(subscribeParams: Record<string, unknown>): Promise<HcEventSnapshot> {
    this.framed = false;
    this.lineBuffer = Buffer.alloc(0);
    this.channelZeroText = "";
    this.channelZeroDecoder = new StringDecoder("utf8");
    this.eventText = "";
    this.eventDecoder = new StringDecoder("utf8");
    this.eventsChannel = null;
    this.decoder = createHcFrameDecoder();
    this.stderrTail = "";
    let child: ChildProcess;
    try {
      child = spawn(this.command, ["connect"], { env: this.env, stdio: ["pipe", "pipe", "pipe"] });
    } catch (error) {
      throw errorFromUnknown(error);
    }
    this.childProc = child;
    child.stdin?.on("error", () => { /* broken pipe is reported through close/exit */ });
    this.stdoutListener = (chunk: Buffer) => this.handleStdout(chunk);
    child.stdout?.on("data", this.stdoutListener);
    this.stderrListener = (chunk: Buffer) => {
      this.stderrTail = `${this.stderrTail}${chunk.toString("utf8")}`.slice(-512);
    };
    child.stderr?.on("data", this.stderrListener);
    child.on("error", this.boundChildError);
    child.on("exit", this.boundChildExit);

    await new Promise<void>((resolveHello, rejectHello) => {
      this.helloReject = rejectHello;
      this.helloResolve = resolveHello;
      this.armHandshakeTimer(this.handshakeTimeoutMs, `hc connect handshake timed out`);
      this.helloId = this.nextId++;
      const hello = { jsonrpc: "2.0", id: this.helloId, method: "hello", params: { generation: 1, framed: true } };
      if (!this.writeRaw(`${JSON.stringify(hello)}\n`)) {
        this.failHello(new Error("hc connect stdin is unavailable"));
      }
    });
    return await this.subscribeEvents(subscribeParams);
  }

  protected waitForSubscribed(signal?: AbortSignal, timeoutMs = this.handshakeTimeoutMs + this.requestTimeoutMs): Promise<void> {
    if (this.state === "subscribed") return Promise.resolve();
    if (this.stopped || this.state === "closed") return Promise.reject(new Error("HcFramedClient is closed"));
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        settle(new Error("hc connect subscribe timed out"));
      }, Math.max(50, Math.floor(timeoutMs)));
      timer.unref?.();
      const onAbort = () => settle(new Error("hc connect attach aborted"));
      const waiter: ConnectWaiter = {
        resolve: () => settle(null),
        reject: error => settle(error),
      };
      const settle = (error: Error | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        this.connectWaiters.delete(waiter);
        if (error) reject(error);
        else resolve();
      };
      if (signal) {
        if (signal.aborted) {
          settle(new Error("hc connect attach aborted"));
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }
      this.connectWaiters.add(waiter);
    });
  }

  async abortInitialConnect(): Promise<void> {
    if (this.state !== "connecting" || this.everSubscribed) return;
    this.stopped = true;
    const error = new Error("hc connect initial connection cancelled");
    this.failHello(error);
    this.failPending(error);
    this.failConnectWaiters(error);
    await this.terminateCurrentChild({ detachWaitMs: 0, killGraceMs: Math.min(this.killGraceMs, 250), killWaitMs: Math.min(this.killWaitMs, 300) });
    this.clearReconnectTimer();
    this.state = "closed";
  }

  async close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.closePromise = this.closeInternal();
    return this.closePromise;
  }

  protected async closeInternal(): Promise<void> {
    this.stopped = true;
    this.clearReconnectTimer();
    this.abandonedAttachIds.clear();
    this.orphanedChannels.clear();
    this.failHello(new Error("hc connect closed"));
    const closedError = new Error("hc connect closed");
    this.failPending(closedError);
    this.failConnectWaiters(closedError);
    const proc = this.childProc;
    let anyDetached = false;
    for (const session of [...this.attachSessions.values()]) {
      if (session.isRemoteClosed) continue;
      if (session.isDetached) {
        anyDetached = true;
        continue;
      }
      try {
        if (session.detach()) anyDetached = true;
      } catch { /* stdin unavailable */ }
    }
    if (proc && proc.pid !== undefined && proc.exitCode === null && proc.signalCode === null) {
      let exited = false;
      const exitPromise = new Promise<void>(resolveExit => {
        const done = () => {
          exited = true;
          proc.removeListener("exit", done);
          proc.removeListener("error", done);
          resolveExit();
        };
        proc.once("exit", done);
        proc.once("error", done);
      });
      const wait = (ms: number) => new Promise<void>(resolveWait => {
        const timer = setTimeout(resolveWait, ms);
        timer.unref?.();
      });
      const hasExited = () => exited || proc.exitCode !== null || proc.signalCode !== null;
      if (anyDetached && this.detachWaitMs > 0 && !hasExited()) {
        await Promise.race([exitPromise, wait(this.detachWaitMs)]);
      }
      if (!hasExited()) {
        try { proc.kill("SIGTERM"); } catch { /* already exited */ }
        if (this.killGraceMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(this.killGraceMs)]);
      }
      if (!hasExited()) {
        try { proc.kill("SIGKILL"); } catch { /* already exited */ }
        if (this.killWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(this.killWaitMs)]);
      }
    }
    for (const session of [...this.attachSessions.values()]) {
      session.handleTransportClose();
    }
    this.attachSessions.clear();
    await this.terminateCurrentChild({ detachWaitMs: 0 });
    this.state = "closed";
  }

  protected async terminateCurrentChild(options: { detachWaitMs?: number; killGraceMs?: number; killWaitMs?: number } = {}): Promise<void> {
    const proc = this.childProc;
    if (!proc) {
      this.disposeCurrentChild();
      return;
    }
    const detachWaitMs = Math.max(0, Math.floor(options.detachWaitMs ?? this.detachWaitMs));
    const killGraceMs = Math.max(0, Math.floor(options.killGraceMs ?? this.killGraceMs));
    const killWaitMs = Math.max(0, Math.floor(options.killWaitMs ?? this.killWaitMs));
    this.clearHandshakeTimer();
    if (proc.pid !== undefined && proc.exitCode === null && proc.signalCode === null) {
      let exited = false;
      const exitPromise = new Promise<void>(resolveExit => {
        const done = () => {
          exited = true;
          proc.removeListener("exit", done);
          proc.removeListener("error", done);
          resolveExit();
        };
        proc.once("exit", done);
        proc.once("error", done);
      });
      const wait = (ms: number) => new Promise<void>(resolveWait => {
        const timer = setTimeout(resolveWait, ms);
        timer.unref?.();
      });
      const hasExited = () => exited || proc.exitCode !== null || proc.signalCode !== null;
      if (detachWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(detachWaitMs)]);
      if (!hasExited()) {
        try { proc.kill("SIGTERM"); } catch { /* already exited */ }
        if (killGraceMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killGraceMs)]);
      }
      if (!hasExited()) {
        try { proc.kill("SIGKILL"); } catch { /* already exited */ }
        if (killWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killWaitMs)]);
      }
    }
    this.disposeCurrentChild();
  }

  protected disposeCurrentChild(): void {
    this.clearHandshakeTimer();
    const child = this.childProc;
    this.childProc = null;
    if (!child) return;
    if (this.stdoutListener) child.stdout?.removeListener("data", this.stdoutListener);
    if (this.stderrListener) child.stderr?.removeListener("data", this.stderrListener);
    child.removeListener("error", this.boundChildError);
    child.removeListener("exit", this.boundChildExit);
    this.stdoutListener = null;
    this.stderrListener = null;
    try { child.stdin?.destroy(); } catch { /* closed */ }
    try { child.stdout?.destroy(); } catch { /* closed */ }
    try { child.stderr?.destroy(); } catch { /* closed */ }
  }

  protected handleChildError(error: Error): void {
    if (this.helloReject) {
      this.failHello(error);
      return;
    }
    if (this.stopped) return;
    if (!this.everSubscribed) {
      this.failInitialSubscribe(error);
      return;
    }
    this.handleDisconnect(error);
  }

  protected handleChildExit(code: number | null, signal: NodeJS.Signals | null): void {
    if (this.helloReject) {
      const suffix = this.stderrTail.trim();
      const detail = code !== null ? ` (code ${code})` : signal ? ` (${signal})` : "";
      this.failHello(new Error(`hc connect exited before subscribe${detail}${suffix ? `: ${suffix}` : ""}`));
      return;
    }
    if (this.stopped) return;
    if (!this.everSubscribed) {
      const suffix = this.stderrTail.trim();
      const detail = code !== null ? ` (code ${code})` : signal ? ` (${signal})` : "";
      this.failInitialSubscribe(new Error(`hc connect exited before subscribe${detail}${suffix ? `: ${suffix}` : ""}`));
      return;
    }
    const detail = code !== null ? `code ${code}` : signal ? String(signal) : "closed";
    this.handleDisconnect(new Error(`hc connect exited (${detail})`));
  }

  protected handleDisconnect(error: Error): void {
    if (this.state === "closed" || this.state === "reconnecting") return;
    this.framed = false;
    this.eventsChannel = null;
    this.abandonedAttachIds.clear();
    this.orphanedChannels.clear();
    this.state = "reconnecting";
    this.failPending(error);
    for (const session of [...this.attachSessions.values()]) {
      session.handleTransportClose(error);
    }
    this.attachSessions.clear();
    this.emit("disconnected", error);
    if (this.stopped) return;
    const schedule = () => {
      if (this.stopped || this.state !== "reconnecting") return;
      this.scheduleReconnect();
    };
    void this.terminateCurrentChild({ detachWaitMs: 0 }).then(schedule, schedule);
  }

  protected scheduleReconnect(): void {
    if (this.stopped) return;
    this.clearReconnectTimer();
    const delay = Math.min(this.reconnectMaxMs, this.reconnectMinMs * (2 ** Math.min(this.reconnectAttempts, 10)));
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.attemptReconnect();
    }, delay);
    this.reconnectTimer.unref?.();
  }

  protected async attemptReconnect(): Promise<void> {
    if (this.stopped || this.state !== "reconnecting") return;
    if (this.reconnectPromise) return this.reconnectPromise;
    this.state = "connecting";
    this.reconnectPromise = (async () => {
      try {
        await this.openConnection({});
        this.resolveConnectWaiters();
      } catch {
        await this.terminateCurrentChild({ detachWaitMs: 0 });
        if (this.stopped) return;
        this.state = "reconnecting";
        this.scheduleReconnect();
      } finally {
        this.reconnectPromise = null;
      }
    })();
    return this.reconnectPromise;
  }

}
