import { once } from "node:events";
import { postBoardJson, probeBoardHealth, readBoardServerInfo } from "../client/discovery.js";
import type { BoardServerInfo } from "../client/types.js";
import { assertBoardHealth, sleep } from "./helpers.js";
import type { BoardTui } from "../tui/index.js";

interface TuiSessionOptions {
  home: string;
  hostHome: string;
  sessionId: string;
  env?: NodeJS.ProcessEnv;
}

function monitorHealth(info: BoardServerInfo, finish: () => void): NodeJS.Timeout {
  let misses = 0;
  let checking = false;
  return setInterval(() => {
    if (checking) return;
    checking = true;
    void probeBoardHealth(info, 1200).then(alive => {
      misses = alive ? 0 : misses + 1;
      if (misses >= 3) finish();
    }).catch(() => {}).finally(() => { checking = false; });
  }, 2000);
}

export async function runTuiSession(options: TuiSessionOptions): Promise<number> {
  const { home, hostHome, sessionId, env = process.env } = options;
  const ownTerminal = env.HC_TERMINAL_ID;
  const payload = { sessionId, pid: process.pid, home, ...(ownTerminal && { hcTerminal: ownTerminal }) };
  let info: BoardServerInfo | null = null;
  let pollTimer: NodeJS.Timeout | undefined;
  let tui: BoardTui | undefined;
  const controller = new AbortController();
  const { signal } = controller;
  const finish = () => controller.abort();
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  for (const name of signals) process.on(name, finish);
  try {
    const deadline = Date.now() + 8000;
    let acquired = false;
    while (!signal.aborted && Date.now() < deadline) {
      if (!info) {
        const candidate = readBoardServerInfo(hostHome);
        if (candidate && await probeBoardHealth(candidate, 1200)) {
          await assertBoardHealth(candidate);
          info = candidate;
        }
      }
      if (signal.aborted) return 0;
      if (info) {
        const result = await postBoardJson(info, "POST", "/api/sessions/acquire", payload, 2000);
        acquired = result.ok;
        if (acquired) break;
      }
      await sleep(150);
    }
    if (signal.aborted) return 0;
    if (!info || !acquired) throw new Error("Board TUI could not connect to the running service.");
    const [{ BoardTui: BoardTuiClass }, { createOnlineBoardTuiSource }] = await Promise.all([
      import("../tui/index.js"),
      import("../tui/data.js"),
    ]);
    if (signal.aborted) return 0;
    tui = new BoardTuiClass({
      source: createOnlineBoardTuiSource(info, { home }),
      home,
      treeRoot: ownTerminal ?? null,
      appLabel: "herdr-bots board",
      initialScope: ownTerminal ? "tree" : "workspace",
      onQuit: finish,
    });
    tui.start();
    pollTimer = monitorHealth(info, finish);
    if (!signal.aborted) await once(signal, "abort");
    return 0;
  } finally {
    for (const name of signals) process.off(name, finish);
    clearInterval(pollTimer);
    try { tui?.stop(); } catch { /* terminal already restored */ }
    if (info) {
      try {
        await postBoardJson(info, "POST", "/api/sessions/release", { sessionId }, 1500);
      } catch { /* board already gone */ }
    }
  }
}
