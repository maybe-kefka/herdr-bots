import { requestFsWatch } from "../../shared/api/endpoints.js";
import type { FsWatchResponse } from "../../entities/fs-tree/types.js";
import type { FsBrowserState } from "./model.js";
import { dropDirSubtree, requestContext } from "./model.js";
import {
  acceptFsWatchResponse, completeFsWatchRequest, createFsWatchQueue, declareFsWatchPaths,
  markFsWatchFailure, resetFsWatchQueue, watchResponseUnusablePaths,
  type FsLiveState, type FsWatchDeclaration, type FsWatchQueueState,
} from "./events.js";

interface Current<T> {
  readonly current: T;
}

export interface FsWatchSink {
  readonly liveRef: Current<FsLiveState>;
  readonly stateRef: Current<FsBrowserState>;
  readonly applyLive: (next: FsLiveState) => void;
  readonly apply: (next: FsBrowserState) => void;
}

export interface FsWatchLease {
  declare(clientId: string | null, home: string | null, paths: readonly string[]): void;
  release(): void;
}

export interface FsWatchController {
  open(sink: FsWatchSink): FsWatchLease;
  reset(): void;
}

export interface FsWatchControllerOptions {
  readonly request: (
    clientId: string,
    home: string,
    paths: readonly string[],
  ) => Promise<FsWatchResponse>;
}

interface WatchOwner {
  readonly id: number;
  readonly sink: FsWatchSink;
  clientId: string | null;
  home: string | null;
  paths: readonly string[];
  order: number;
}

function watchErrorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)) || "watch-request-failed";
}

function declarationKey(epoch: number, seq: number): string {
  return `${epoch}:${seq}`;
}

// 连接作用域 watch 控制器：同一 SSE 连接跨文件视图挂载共享串行队列。
// 卸载文件视图时如果队列已空，就在同一租约下声明空路径集合以释放服务端 watcher，
// 新挂载/切换工作区/重连的最新声明会覆盖待发空声明，迟到响应按 epoch+seq 栅栏丢弃。
export function createFsWatchController(options: FsWatchControllerOptions): FsWatchController {
  let queue: FsWatchQueueState = createFsWatchQueue();
  const owners = new Map<number, WatchOwner>();
  const declarationOwners = new Map<string, number | null>();
  let lastLease: { clientId: string; home: string } | null = null;
  let nextOwnerId = 1;
  let orderCounter = 0;

  const settle = (
    declaration: FsWatchDeclaration,
    ownerId: number | null,
    response: FsWatchResponse | null,
    error: unknown,
    failed: boolean,
  ): void => {
    const result = completeFsWatchRequest(queue, declaration);
    queue = result.state;
    declarationOwners.delete(declarationKey(declaration.epoch, declaration.seq));
    if (result.accepted) {
      const owner = ownerId !== null ? owners.get(ownerId) ?? null : null;
      const sink = owner?.sink ?? null;
      if (sink) {
        const live = sink.liveRef.current;
        const browser = sink.stateRef.current;
        if (live.clientId === declaration.clientId && live.home === declaration.home
            && browser.home === declaration.home) {
          if (failed) {
            sink.applyLive(markFsWatchFailure(live, watchErrorMessage(error)));
          } else if (response) {
            sink.applyLive(acceptFsWatchResponse(live, declaration.clientId, declaration.home, response));
            const unusable = watchResponseUnusablePaths(response);
            if (unusable.length > 0) {
              const context = requestContext(sink.stateRef.current);
              if (context && context.home === declaration.home) {
                let next = sink.stateRef.current;
                for (const path of unusable) next = dropDirSubtree(next, context, path);
                if (next !== sink.stateRef.current) sink.apply(next);
              }
            }
          }
        }
      }
    }
    if (result.request) {
      const nextOwner = declarationOwners.get(declarationKey(result.request.epoch, result.request.seq)) ?? null;
      run(result.request, nextOwner);
    }
  };

  const run = (declaration: FsWatchDeclaration, ownerId: number | null): void => {
    void options.request(declaration.clientId, declaration.home, declaration.paths)
      .then(response => settle(declaration, ownerId, response, null, false))
      .catch(error => settle(declaration, ownerId, null, error, true));
  };

  const dispatch = (
    clientId: string,
    home: string,
    paths: readonly string[],
    ownerId: number | null,
  ): void => {
    const previousEpoch = queue.epoch;
    const previousKey = declarationKey(queue.epoch, queue.latestSeq);
    const step = declareFsWatchPaths(queue, clientId, home, paths);
    queue = step.state;
    if (queue.epoch !== previousEpoch) {
      declarationOwners.clear();
    }
    const nextKey = declarationKey(queue.epoch, queue.latestSeq);
    if (step.request) {
      declarationOwners.set(declarationKey(step.request.epoch, step.request.seq), ownerId);
    } else if (nextKey !== previousKey && queue.latestSeq > 0) {
      declarationOwners.set(nextKey, ownerId);
    }
    if (step.request) run(step.request, ownerId);
  };

  const latestOwner = (): WatchOwner | null => {
    let latest: WatchOwner | null = null;
    for (const owner of owners.values()) {
      if (!latest || owner.order > latest.order) latest = owner;
    }
    return latest;
  };

  const reset = (): void => {
    queue = resetFsWatchQueue(queue, null, null);
    declarationOwners.clear();
    lastLease = null;
    for (const owner of owners.values()) {
      owner.clientId = null;
      owner.home = null;
      owner.paths = [];
    }
  };

  return {
    open(sink) {
      const id = nextOwnerId;
      nextOwnerId += 1;
      const owner: WatchOwner = {
        id,
        sink,
        clientId: null,
        home: null,
        paths: [],
        order: 0,
      };
      owners.set(id, owner);
      return {
        declare(clientId, home, paths) {
          const active = owners.get(id);
          if (!active) return;
          active.clientId = clientId;
          active.home = home;
          active.paths = [...paths];
          active.order = ++orderCounter;
          if (!clientId) {
            reset();
            return;
          }
          if (!home) {
            const lease = lastLease;
            if (!lease) {
              queue = resetFsWatchQueue(queue, null, null);
              declarationOwners.clear();
              return;
            }
            dispatch(lease.clientId, lease.home, [], id);
            return;
          }
          lastLease = { clientId, home };
          dispatch(clientId, home, active.paths, id);
        },
        release() {
          const removed = owners.get(id);
          if (!removed) return;
          owners.delete(id);
          if (owners.size > 0) {
            const latest = latestOwner();
            if (latest && latest.clientId && latest.home) {
              dispatch(latest.clientId, latest.home, latest.paths, latest.id);
            } else if (latest && latest.clientId && !latest.home) {
              const lease = lastLease;
              if (lease) dispatch(lease.clientId, lease.home, [], latest.id);
            }
            return;
          }
          const lease = lastLease
            ?? (queue.clientId && queue.home ? { clientId: queue.clientId, home: queue.home } : null);
          if (!lease) return;
          dispatch(lease.clientId, lease.home, [], null);
        },
      };
    },
    reset,
  };
}

let sharedController: FsWatchController | null = null;

export function openFsWatchLease(sink: FsWatchSink, request = requestFsWatch): FsWatchLease {
  if (!sharedController) sharedController = createFsWatchController({ request });
  return sharedController.open(sink);
}

export function resetSharedFsWatch(): void {
  sharedController?.reset();
}
