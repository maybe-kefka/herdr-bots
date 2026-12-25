import { randomBytes } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isRecord } from "../store/index.js";
import { HcFramedAttachSession, type HcAttachResult, type HcClientAttachSession } from "../hc/index.js";
import { sendJson, SSE_HEADERS } from "./http.js";
import { parseBoundedQueryInt, terminalDimensions } from "./terminal-view.js";
import type { InteractiveTerminalSession, TerminalStreamSession } from "./types.js";
import { BoardServerTerminalApiRoutes } from "./routes-terminal.js";

// 看板终端 SSE 实时流路由（交互、只读观察与统一事件 attach）。
export abstract class BoardServerTerminalStreamRoutes extends BoardServerTerminalApiRoutes {
  protected async handleTerminalStream(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const self = this;
            const params = await self.prepareTerminalStream(url, res);
            if (!params) return;
            const { id, state, requestedMode, targetCols, targetRows, interactiveCols, interactiveRows, history } = params;

                let fallbackReason: string | null = null;
                let framed: HcFramedAttachSession | null = null;
                let attached: HcAttachResult | null = null;
                let unifiedAttach: HcClientAttachSession | null = null;
                let unifiedAttachRole: "interactive" | "observe" | null = null;
                let streamAborted = false;
                let cancelConnect: (() => Promise<void>) | null = null;
                const onEarlyAbort = () => {
                  streamAborted = true;
                  if (cancelConnect) void cancelConnect();
                };
                req.once("close", onEarlyAbort);
                req.once("aborted", onEarlyAbort);
                res.once("close", onEarlyAbort);
                res.once("error", onEarlyAbort);
                const removeEarlyAbort = () => {
                  req.removeListener("close", onEarlyAbort);
                  req.removeListener("aborted", onEarlyAbort);
                  res.removeListener("close", onEarlyAbort);
                  res.removeListener("error", onEarlyAbort);
                };
                if (req.destroyed || res.destroyed || res.writableEnded || res.writableFinished) streamAborted = true;
                const unifiedSubscribedNow = Boolean(this.unifiedClient && this.unifiedClient.isSubscribed());
                const unifiedInitialPending = Boolean(!this.unifiedMode && this.unifiedClient && this.unifiedClient.currentState() === "connecting" && requestedMode === "interactive");
                const useUnifiedAttach = unifiedSubscribedNow || unifiedInitialPending;
                if (requestedMode === "interactive") {
                  let manageable = false;
                  try {
                    await this.resolveManageableTerminal(id);
                    manageable = true;
                  } catch (error) {
                    fallbackReason = error instanceof Error ? error.message : String(error);
                  }
                  if (manageable && !streamAborted && !this.stopped) {
                    if (useUnifiedAttach && this.unifiedClient) {
                      const clientRef = this.unifiedClient;
                      const controller = new AbortController();
                      let attachPromise: Promise<HcClientAttachSession> | null = null;
                      let cancelPromise: Promise<void> | null = null;
                      const cancelCandidate = (): Promise<void> => {
                        if (!cancelPromise) {
                          cancelPromise = this.trackInteractiveClosure((async () => {
                            controller.abort();
                            await attachPromise?.catch(() => undefined);
                          })());
                        }
                        return cancelPromise;
                      };
                      const connectEntry = { cancel: cancelCandidate };
                      this.activeInteractiveConnects.add(connectEntry);
                      cancelConnect = cancelCandidate;
                      try {
                        attachPromise = clientRef.attach({
                          terminal: id,
                          cols: interactiveCols,
                          rows: interactiveRows,
                          history,
                          observe: false,
                          resizeNotifications: true,
                        }, { signal: controller.signal });
                        unifiedAttach = await attachPromise;
                        unifiedAttachRole = "interactive";
                      } catch (error) {
                        if (!streamAborted && !this.stopped) {
                          fallbackReason = error instanceof Error ? error.message : String(error);
                        }
                        unifiedAttach = null;
                        unifiedAttachRole = null;
                      } finally {
                        this.activeInteractiveConnects.delete(connectEntry);
                        cancelConnect = null;
                      }
                    } else {
                      const candidate = new HcFramedAttachSession({ env: this.env });
                      let cancelPromise: Promise<void> | null = null;
                      const cancelCandidate = (): Promise<void> => {
                        if (!cancelPromise) {
                          cancelPromise = this.trackInteractiveClosure(candidate.terminate({
                            detachWaitMs: this.interactiveDetachGraceMs,
                            killGraceMs: this.observerKillGraceMs,
                          }).catch(() => undefined));
                        }
                        return cancelPromise;
                      };
                      const connectEntry = { cancel: cancelCandidate };
                      this.activeInteractiveConnects.add(connectEntry);
                      cancelConnect = cancelCandidate;
                      try {
                        attached = await candidate.attach({
                          terminal: id,
                          cols: interactiveCols,
                          rows: interactiveRows,
                          history,
                          observe: false,
                          resizeNotifications: true,
                        });
                        framed = candidate;
                      } catch (error) {
                        await cancelCandidate();
                        fallbackReason = error instanceof Error ? error.message : String(error);
                        framed = null;
                        attached = null;
                      } finally {
                        this.activeInteractiveConnects.delete(connectEntry);
                        cancelConnect = null;
                      }
                    }
                  }
                } else if (unifiedSubscribedNow && this.unifiedClient && !streamAborted && !this.stopped) {
                  const clientRef = this.unifiedClient;
                  const controller = new AbortController();
                  let attachPromise: Promise<HcClientAttachSession> | null = null;
                  let cancelPromise: Promise<void> | null = null;
                  const cancelCandidate = (): Promise<void> => {
                    if (!cancelPromise) {
                      cancelPromise = this.trackInteractiveClosure((async () => {
                        controller.abort();
                        await attachPromise?.catch(() => undefined);
                      })());
                    }
                    return cancelPromise;
                  };
                  const connectEntry = { cancel: cancelCandidate };
                  this.activeInteractiveConnects.add(connectEntry);
                  cancelConnect = cancelCandidate;
                  try {
                    attachPromise = clientRef.attach({
                      terminal: id,
                      cols: targetCols,
                      rows: targetRows,
                      history,
                      observe: true,
                      resizeNotifications: false,
                    }, { signal: controller.signal });
                    unifiedAttach = await attachPromise;
                    unifiedAttachRole = "observe";
                  } catch {
                    unifiedAttach = null;
                    unifiedAttachRole = null;
                  } finally {
                    this.activeInteractiveConnects.delete(connectEntry);
                    cancelConnect = null;
                  }
                }
                removeEarlyAbort();
                if (streamAborted || this.stopped || req.destroyed || res.destroyed || res.writableEnded || res.writableFinished) {
                  if (unifiedAttach) {
                    const active = unifiedAttach;
                    unifiedAttach = null;
                    unifiedAttachRole = null;
                    try { active.detach(); } catch { /* already closed */ }
                  }
                  if (framed) {
                    await this.trackInteractiveClosure(framed.terminate({
                      detachWaitMs: this.interactiveDetachGraceMs,
                      killGraceMs: this.observerKillGraceMs,
                    }).catch(() => undefined));
                    framed = null;
                    attached = null;
                  }
                  return;
                }
            const hasInteractiveSource = Boolean(framed && attached) || Boolean(unifiedAttach && unifiedAttachRole === "interactive");
            const streamId = hasInteractiveSource ? randomBytes(16).toString("base64url") : null;
            const interactiveMetaCols = unifiedAttach && unifiedAttachRole === "interactive" ? unifiedAttach.cols : (attached?.cols ?? interactiveCols);
            const interactiveMetaRows = unifiedAttach && unifiedAttachRole === "interactive" ? unifiedAttach.rows : (attached?.rows ?? interactiveRows);
            const liveMetaCols = unifiedAttach ? unifiedAttach.cols : targetCols;
            const liveMetaRows = unifiedAttach ? unifiedAttach.rows : targetRows;
            let cleaned = false;
            let child: ChildProcess | null = null;
            let heartbeat: NodeJS.Timeout | null = null;
            let killTimer: NodeJS.Timeout | null = null;
            let settleTimer: NodeJS.Timeout | null = null;
            let stopPromise: Promise<void> | null = null;
            let interactiveStopPromise: Promise<void> | null = null;
            let interactiveFailed = false;
            let interactiveRemoteClosed = false;
            let lastCols = targetCols;
            let lastRows = targetRows;
            let session: TerminalStreamSession | null = null;
            let interactiveSession: InteractiveTerminalSession | null = null;

            function writeEvent(event: string, payload: unknown): boolean {
              if (cleaned || res.destroyed || res.writableEnded || res.writableFinished) return false;
              try {
                res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
                return true;
              } catch {
                teardown();
                return false;
              }
            }

            function teardown(closeResponse = false): void {
              if (cleaned) return;
              cleaned = true;
              if (heartbeat) { clearInterval(heartbeat); heartbeat = null; }
              if (killTimer) { clearTimeout(killTimer); killTimer = null; }
              if (session) self.terminalStreams.delete(session);
              if (streamId) self.interactiveStreams.delete(streamId);
              req.removeListener("close", onRequestClose);
              res.removeListener("close", onResponseClose);
              res.removeListener("error", onResponseError);
              if (closeResponse && !res.writableEnded) {
                try { res.end(); } catch { /* already closed */ }
              }
            }

            function stopObserveChild(): Promise<void> {
              const proc = child;
              if (!proc || proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve();
              if (stopPromise) return stopPromise;
              stopPromise = new Promise<void>((resolveStop) => {
                let settled = false;
                const settle = () => {
                  if (settled) return;
                  settled = true;
                  if (killTimer) { clearTimeout(killTimer); killTimer = null; }
                  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
                  proc.removeListener("exit", settle);
                  proc.removeListener("error", settle);
                  resolveStop();
                };
                proc.once("exit", settle);
                proc.once("error", settle);
                try { proc.kill("SIGTERM"); } catch { settle(); return; }
                killTimer = setTimeout(() => {
                  killTimer = null;
                  try {
                    if (proc.exitCode === null && proc.signalCode === null) proc.kill("SIGKILL");
                  } catch { /* already exited */ }
                  settleTimer = setTimeout(settle, 500);
                  settleTimer.unref?.();
                }, self.observerKillGraceMs);
                killTimer.unref?.();
              });
              return stopPromise;
            }

            function stopInteractiveChild(): Promise<void> {
              const activeSession = framed;
              if (!activeSession || !interactiveSession) return Promise.resolve();
              if (interactiveStopPromise) return interactiveStopPromise;
              const promise = activeSession.terminate({
                detachWaitMs: interactiveRemoteClosed ? 0 : self.interactiveDetachGraceMs,
                killGraceMs: self.observerKillGraceMs,
              }).catch(() => undefined);
              interactiveStopPromise = promise;
              self.trackInteractiveClosure(promise);
              return promise;
            }

            function stopChild(): Promise<void> {
              if (unifiedAttach) {
                const active = unifiedAttach;
                if (!active.isDetached && !active.isRemoteClosed) active.detach();
                return Promise.resolve();
              }
              return framed ? stopInteractiveChild() : stopObserveChild();
            }

            function onRequestClose(): void {
              teardown();
              void stopChild();
            }

            function onResponseClose(): void {
              teardown();
              void stopChild();
            }

            function onResponseError(): void {
              teardown();
              void stopChild();
            }

            function onObserveStdout(chunk: Buffer): void {
              if (!writeEvent("chunk", { data: chunk.toString("base64") })) {
                teardown();
                void stopChild();
              }
            }

            function onObserveError(): void {
              if (cleaned) return;
              writeEvent("end", { id, reason: "observer-error" });
              teardown(true);
              void stopChild();
            }

            function onObserveClose(code: number | null): void {
              if (cleaned) return;
              const reason = code === 0 ? "finished" : "observer-exit";
              writeEvent("end", { id, reason });
              teardown(true);
            }

            function onUnifiedObserveClose(info: unknown): void {
              if (cleaned) return;
              const payload = isRecord(info) ? info : {};
              const graceful = payload.graceful === true;
              const code = typeof payload.code === "number" ? payload.code : null;
              const reason = graceful || code === 0 ? "finished" : "observer-exit";
              writeEvent("end", { id, reason });
              teardown(true);
              void stopChild();
            }

            function onUnifiedObserveError(): void {
              if (cleaned) return;
              writeEvent("end", { id, reason: "observer-error" });
              teardown(true);
              void stopChild();
            }

            function onSessionData(chunk: Buffer): void {
              if (!writeEvent("chunk", { data: chunk.toString("base64") })) {
                teardown();
                void stopChild();
              }
            }

            function onSessionResize(size: { cols: number; rows: number }): void {
              if (cleaned) return;
              if (!writeEvent("size", { id, cols: size.cols, rows: size.rows })) {
                teardown();
                void stopChild();
              }
            }

            function onSessionClose(info: unknown): void {
              if (cleaned) return;
              interactiveRemoteClosed = true;
              const payload = isRecord(info) ? info : {};
              const graceful = payload.graceful === true;
              const code = typeof payload.code === "number" ? payload.code : null;
              const reason = graceful || code === 0 ? "finished" : "interactive-exit";
              writeEvent("end", { id, reason });
              teardown(true);
              void stopChild();
            }

            function onSessionError(): void {
              if (cleaned) return;
              interactiveFailed = true;
              writeEvent("end", { id, reason: "interactive-error" });
              teardown(true);
              void stopChild();
            }

            if (hasInteractiveSource && streamId && interactiveSession === null) {
              const sharedInteractive = unifiedAttachRole === "interactive" ? unifiedAttach : null;
              const perStreamInteractive = framed;
              interactiveSession = {
                streamId,
                terminalId: id,
                sendInput(dataBase64: string) {
                  if (cleaned || interactiveFailed) return false;
                  const payload = Buffer.from(dataBase64, "base64");
                  if (sharedInteractive) return sharedInteractive.sendInput(payload);
                  return perStreamInteractive ? perStreamInteractive.sendInput(payload) : false;
                },
                resize(nextCols: number, nextRows: number) {
                  if (cleaned || interactiveFailed) return false;
                  if (sharedInteractive) return sharedInteractive.sendResize(nextCols, nextRows);
                  return perStreamInteractive ? perStreamInteractive.sendResize(nextCols, nextRows) : false;
                },
                async close() {
                  teardown(true);
                  await stopChild();
                },
              };
              self.interactiveStreams.set(streamId, interactiveSession);
              if (sharedInteractive) {
                sharedInteractive.on("data", onSessionData);
                sharedInteractive.on("resize", onSessionResize);
                sharedInteractive.on("close", onSessionClose);
                sharedInteractive.on("error", onSessionError);
              } else if (perStreamInteractive) {
                perStreamInteractive.on("data", onSessionData);
                perStreamInteractive.on("resize", onSessionResize);
                perStreamInteractive.on("close", onSessionClose);
                perStreamInteractive.on("error", onSessionError);
              }
            } else {
              session = {
                terminalId: id,
                notifySize(nextCols: number, nextRows: number) {
                  if (cleaned) return;
                  if (nextCols === lastCols && nextRows === lastRows) return;
                  lastCols = nextCols;
                  lastRows = nextRows;
                  if (!writeEvent("size", { id, cols: nextCols, rows: nextRows })) {
                    teardown();
                    void stopChild();
                  }
                },
                async close() {
                  teardown(true);
                  await stopChild();
                },
              };
              self.terminalStreams.add(session);
              if (unifiedAttach && unifiedAttachRole === "observe") {
                unifiedAttach.on("data", onObserveStdout);
                unifiedAttach.on("close", onUnifiedObserveClose);
                unifiedAttach.on("error", onUnifiedObserveError);
              }
            }

            const metaPayload = (unifiedAttachRole === "interactive" || (framed && streamId))
              ? { id, streamId, mode: "interactive", cols: interactiveMetaCols, rows: interactiveMetaRows, state }
              : fallbackReason
                ? { id, mode: "live", streamId: null, cols: targetCols, rows: targetRows, state, fallbackReason }
                : { id, mode: "live", cols: liveMetaCols, rows: liveMetaRows, state };
            req.on("close", onRequestClose);
            res.on("close", onResponseClose);
            res.on("error", onResponseError);
            try {
              res.write(`event: meta\ndata: ${JSON.stringify(metaPayload)}\n\n`);
            } catch {
              teardown(true);
              void stopChild();
              return;
            }
            if (res.destroyed || res.writableEnded || res.writableFinished) {
              teardown();
              void stopChild();
              return;
            }
            heartbeat = setInterval(() => {
              if (cleaned || res.destroyed || res.writableEnded) return;
              try {
                res.write(": ping\n\n");
              } catch {
                teardown();
                void stopChild();
                return;
              }
              if (res.destroyed || res.writableEnded) {
                teardown();
                void stopChild();
              }
            }, self.streamHeartbeatMs);
            heartbeat.unref?.();
            if (!framed && !unifiedAttach) {
              try {
                child = spawn("hc", ["attach", "--observe", "--history", String(history), id], {
                  env: self.env,
                  stdio: ["ignore", "pipe", "pipe"],
                });
              } catch {
                writeEvent("end", { id, reason: "observer-error" });
                teardown(true);
                return;
              }
              child.stdout?.on("data", onObserveStdout);
              child.stderr?.on("data", () => { /* observer notices are not streamed */ });
              child.on("error", onObserveError);
              child.on("close", onObserveClose);
            }
            return;
  }
}
