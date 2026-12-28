import type { FsWatchResponse } from "../../entities/fs-tree/types.js";
import type { FsBrowserState } from "./model.js";
import { dropDirSubtree, requestContext } from "./model.js";
import {
  acceptFsWatchResponse, completeFsWatchRequest, createFsWatchQueue, declareFsWatchPaths,
  markFsWatchFailure, resetFsWatchQueue, watchResponseUnusablePaths,
  type FsLiveState, type FsWatchDeclaration,
} from "./events.js";

interface Current<T> {
  readonly current: T;
}

export interface FsWatchDispatcherOptions {
  readonly request: (
    clientId: string,
    home: string,
    paths: readonly string[],
  ) => Promise<FsWatchResponse>;
  readonly liveRef: Current<FsLiveState>;
  readonly stateRef: Current<FsBrowserState>;
  readonly applyLive: (next: FsLiveState) => void;
  readonly apply: (next: FsBrowserState) => void;
}

export interface FsWatchDispatcher {
  declare(clientId: string | null, home: string | null, paths: readonly string[]): void;
  reset(): void;
}

function watchErrorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)) || "watch-request-failed";
}

// 串行化 watch 声明：同一租约在途完成后再发送最新集合，旧响应与旧租约结果不再污染 live 状态。
export function createFsWatchDispatcher(options: FsWatchDispatcherOptions): FsWatchDispatcher {
  let queue = createFsWatchQueue();

  const run = (declaration: FsWatchDeclaration): void => {
    void options.request(declaration.clientId, declaration.home, declaration.paths)
      .then(response => {
        const result = completeFsWatchRequest(queue, declaration);
        queue = result.state;
        if (result.accepted) {
          const live = options.liveRef.current;
          const browser = options.stateRef.current;
          if (live.clientId === declaration.clientId && live.home === declaration.home
              && browser.home === declaration.home) {
            options.applyLive(acceptFsWatchResponse(live, declaration.clientId, declaration.home, response));
            const unusable = watchResponseUnusablePaths(response);
            if (unusable.length > 0) {
              const context = requestContext(options.stateRef.current);
              if (context && context.home === declaration.home) {
                let next = options.stateRef.current;
                for (const path of unusable) next = dropDirSubtree(next, context, path);
                if (next !== options.stateRef.current) options.apply(next);
              }
            }
          }
        }
        if (result.request) run(result.request);
      })
      .catch(error => {
        const result = completeFsWatchRequest(queue, declaration);
        queue = result.state;
        if (result.accepted) {
          const live = options.liveRef.current;
          if (live.clientId === declaration.clientId && live.home === declaration.home
              && options.stateRef.current.home === declaration.home) {
            options.applyLive(markFsWatchFailure(live, watchErrorMessage(error)));
          }
        }
        if (result.request) run(result.request);
      });
  };

  return {
    declare(clientId, home, paths) {
      const step = declareFsWatchPaths(queue, clientId, home, paths);
      queue = step.state;
      if (step.request) run(step.request);
    },
    reset() {
      queue = resetFsWatchQueue(queue, null, null);
    },
  };
}
