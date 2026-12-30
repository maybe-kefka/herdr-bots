import { cleanupTerminalRecord, type TerminalCleanupAdapter, type TerminalCleanupOperation } from "@herdr-bots/hc/cleanup";
import {
  hcExec,
  hcFailure,
  hcGetDetail,
  type TerminalGuard,
  listLocalTerminalDetails,
  type HcExecResult,
  type HcTerminalDetail,
} from "./collab-terminal.js";

export type CloseStage = "resolve" | "guard" | "kill" | "rm";

export interface CloseResult<ExtraStage extends string = never> {
  id: string;
  target: string;
  address: string | null;
  name: string | null;
  initialState: "live" | "finished" | "unknown";
  operation: "kill+rm" | "rm" | "none";
  ok: boolean;
  stage?: CloseStage | ExtraStage;
  error?: string;
}

export interface CloseOutcome<ExtraStage extends string = never> {
  ok: boolean;
  results: CloseResult<ExtraStage>[];
}

interface CloseExtension<ExtraStage extends string> {
  isProtected?: TerminalGuard;
  afterClose?: {
    stage: ExtraStage;
    run(detail: HcTerminalDetail, self: HcTerminalDetail): void;
  };
}

function describe(terminal: HcTerminalDetail): string {
  return `${terminal.address} (${terminal.name ?? "-"}, scope=${terminal.labels.scope ?? "-"})`;
}

function initialStateOf(state: string | undefined): "live" | "finished" | "unknown" {
  if (state === "live") return "live";
  if (state === "finished") return "finished";
  return "unknown";
}

function isAncestor(ancestor: string, terminal: HcTerminalDetail, byAddress: Map<string, HcTerminalDetail>): boolean {
  const seen = new Set<string>([terminal.address]);
  let parent = terminal.parent;
  while (parent && !seen.has(parent)) {
    if (parent === ancestor) return true;
    seen.add(parent);
    parent = byAddress.get(parent)?.parent ?? null;
  }
  return false;
}

function relationshipGuard(target: HcTerminalDetail, self: HcTerminalDetail, byAddress: Map<string, HcTerminalDetail>): string | null {
  if (target.address === self.address) return `Refusing to close the current terminal ${target.address}`;
  if (isAncestor(target.address, self, byAddress)) {
    return `Refusing to close ancestor terminal ${target.address} of ${self.address}`;
  }
  if (self.labels.owner && self.labels.owner === target.address) {
    return `Refusing to close owner terminal ${target.address} of ${self.address}`;
  }
  return null;
}

function hasCloseAuthority(target: HcTerminalDetail, self: HcTerminalDetail, byAddress: Map<string, HcTerminalDetail>): boolean {
  if (target.labels.owner === self.address) return true;
  if (target.parent === self.address) return true;
  if (isAncestor(self.address, target, byAddress)) return true;
  return Boolean(self.labels.run && target.labels.run === self.labels.run && self.labels.role === "leader");
}

function ownershipError(target: HcTerminalDetail, self: HcTerminalDetail, byAddress: Map<string, HcTerminalDetail>): string | null {
  return hasCloseAuthority(target, self, byAddress)
    ? null
    : `Permission denied: ${target.address} is not owned by ${self.address}`;
}

function depthOf(address: string, byAddress: Map<string, HcTerminalDetail>): number {
  let depth = 0;
  const seen = new Set<string>([address]);
  let current = byAddress.get(address)?.parent ?? null;
  while (current) {
    if (seen.has(current)) break;
    seen.add(current);
    const parent = byAddress.get(current);
    if (!parent) break;
    depth += 1;
    current = parent.parent;
  }
  return depth;
}

function buildChildren(all: HcTerminalDetail[]): Map<string, string[]> {
  const children = new Map<string, string[]>();
  for (const terminal of all) {
    if (!terminal.parent || terminal.parent === terminal.address) continue;
    const list = children.get(terminal.parent) ?? [];
    list.push(terminal.address);
    children.set(terminal.parent, list);
  }
  return children;
}

function descendantsOf(address: string, children: Map<string, string[]>, byAddress: Map<string, HcTerminalDetail>): HcTerminalDetail[] {
  const result: HcTerminalDetail[] = [];
  const seen = new Set<string>();
  const stack = [...(children.get(address) ?? [])];
  while (stack.length) {
    const childAddress = stack.pop()!;
    if (seen.has(childAddress)) continue;
    seen.add(childAddress);
    const child = byAddress.get(childAddress);
    if (!child) continue;
    result.push(child);
    stack.push(...(children.get(childAddress) ?? []));
  }
  return result;
}

function baseResult(token: string, candidate: HcTerminalDetail | null): CloseResult {
  return {
    id: token,
    target: token,
    address: candidate?.address ?? null,
    name: candidate?.name ?? null,
    initialState: initialStateOf(candidate?.state),
    operation: "none",
    ok: false,
  };
}

function failure(token: string, candidate: HcTerminalDetail | null, stage: CloseStage, error: string): CloseResult {
  return { ...baseResult(token, candidate), stage, error };
}

function throwCliFailure(result: HcExecResult, operation: string, address: string): never {
  throw hcFailure(result, `${operation} failed for ${address}`);
}

function closeAdapter(): TerminalCleanupAdapter {
  return {
    timeoutMs: 5000,
    pollIntervalMs: 100,
    async resolve(address: string) {
      const detail = hcGetDetail(address);
      return detail ? { address: detail.address, state: detail.state } : null;
    },
    async kill(address: string) {
      const res = hcExec(["kill", address], 10000);
      if (res.error || res.status !== 0) throwCliFailure(res, "hc kill", address);
    },
    async rm(address: string) {
      const res = hcExec(["rm", address], 10000);
      if (res.error || res.status !== 0) throwCliFailure(res, "hc rm", address);
    },
    sleep(ms: number) {
      return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
    },
  };
}

function resolveToken(
  token: string,
  all: HcTerminalDetail[],
  self: HcTerminalDetail,
  byAddress: Map<string, HcTerminalDetail>,
): { target: HcTerminalDetail | null; error?: string; stage?: CloseStage } {
  if (token.includes("/")) return { target: null, error: `Refusing remote terminal: ${token}`, stage: "guard" };
  const exact = byAddress.get(token);
  if (exact) return { target: exact };
  for (const match of [
    (terminal: HcTerminalDetail) => terminal.name === token,
    (terminal: HcTerminalDetail) => terminal.labels.scope === token,
  ]) {
    const matches = all.filter(match);
    if (!matches.length) continue;
    const manageable = matches.filter(terminal => hasCloseAuthority(terminal, self, byAddress));
    if (manageable.length === 1) return { target: manageable[0] };
    if (manageable.length > 1) {
      return {
        target: null,
        stage: "resolve",
        error: `Ambiguous target "${token}" matches multiple terminals: ${manageable.map(describe).join(", ")}`,
      };
    }
    if (matches.length === 1) return { target: matches[0] };
    return {
      target: null,
      stage: "resolve",
      error: `Ambiguous target "${token}" matches multiple terminals: ${matches.map(describe).join(", ")}`,
    };
  }
  return { target: null, stage: "resolve", error: `Terminal not found: ${token}` };
}

export async function executeClose<ExtraStage extends string = never>(
  tokens: string[], options: { tree?: boolean } = {}, extension: CloseExtension<ExtraStage> = {},
): Promise<CloseOutcome<ExtraStage>> {
  const terminalId = process.env.HC_TERMINAL_ID;
  if (!terminalId) throw new Error("HC_TERMINAL_ID is required to close terminals.");
  if (terminalId.includes("/")) throw new Error(`Refusing remote sender terminal: ${terminalId}`);
  const self = hcGetDetail(terminalId);
  if (!self) throw new Error(`Current terminal not found: ${terminalId}`);
  if (!tokens.length) throw new Error("At least one target terminal is required.");

  const all = listLocalTerminalDetails();
  const byAddress = new Map(all.map(terminal => [terminal.address, terminal]));
  byAddress.set(self.address, self);
  const fullList = [...byAddress.values()];
  const children = buildChildren(fullList);

  const protectedReason = (target: HcTerminalDetail) => extension.isProtected?.(target)
    ? `Refusing to close ${target.kind ?? "infrastructure"} terminal ${target.address}`
    : relationshipGuard(target, self, byAddress);
  const results: CloseResult<ExtraStage>[] = [];
  const selected = new Map<string, HcTerminalDetail>();
  interface ResolvedInput { token: string; candidate: HcTerminalDetail | null; result: CloseResult }
  const resolved: ResolvedInput[] = [];

  for (const token of tokens) {
    const resolution = resolveToken(token, fullList, self, byAddress);
    if (!resolution.target) {
      const result = failure(token, null, resolution.stage ?? "resolve", resolution.error ?? "Terminal not found");
      results.push(result);
      resolved.push({ token, candidate: null, result });
      continue;
    }
    const candidate = resolution.target;
    const result = baseResult(token, candidate);
    const guard = protectedReason(candidate) ?? ownershipError(candidate, self, byAddress);
    if (guard) {
      result.stage = "guard";
      result.error = guard;
    } else if (selected.has(candidate.address)) {
      result.stage = "resolve";
      result.error = `Duplicate terminal selection: ${candidate.address}`;
    } else {
      selected.set(candidate.address, candidate);
    }
    results.push(result);
    resolved.push({ token, candidate, result });
  }

  if (options.tree) {
    for (const input of resolved) {
      if (!input.candidate || input.result.error) continue;
      const descendants = descendantsOf(input.candidate.address, children, byAddress);
      const blocked = descendants.find(protectedReason);
      if (blocked) {
        input.result.stage = "guard";
        input.result.error = `Subtree of ${input.candidate.address} contains protected terminal ${blocked.address}: ${protectedReason(blocked)}`;
        continue;
      }
      for (const descendant of descendants) {
        if (selected.has(descendant.address)) continue;
        selected.set(descendant.address, descendant);
        const result = { ...baseResult(descendant.address, descendant), target: input.token };
        results.push(result);
      }
    }
  }

  const selectedAddresses = new Set(selected.keys());
  for (const input of resolved) {
    if (!input.candidate || input.result.error) continue;
    const activeDescendants = descendantsOf(input.candidate.address, children, byAddress)
      .filter(descendant => descendant.state === "live" && !selectedAddresses.has(descendant.address));
    if (activeDescendants.length) {
      input.result.stage = "guard";
      input.result.error = `Terminal ${input.candidate.address} has active descendant terminals not included in this cleanup (${activeDescendants.map(entry => entry.address).join(", ")}); pass --tree or close them first`;
    }
  }

  const order = new Map(results.map((result, index) => [result, index]));
  const processable = results
    .filter(result => result.ok || (!result.error && result.address && selected.has(result.address)))
    .sort((a, b) => {
      const depthA = depthOf(a.address!, byAddress);
      const depthB = depthOf(b.address!, byAddress);
      if (depthA !== depthB) return depthB - depthA;
      return (order.get(a) ?? 0) - (order.get(b) ?? 0);
    });

  const adapter = closeAdapter();
  for (const result of processable) {
    const detail = selected.get(result.address!)!;
    const initialState = initialStateOf(detail.state);
    result.initialState = initialState;
    result.operation = initialState === "live" ? "kill+rm" : "rm";
    try {
      const operation: TerminalCleanupOperation = await cleanupTerminalRecord(
        adapter,
        detail.address,
        initialState,
        stage => {
          result.stage = stage;
          if (stage === "kill") result.operation = "kill+rm";
        },
      );
      result.operation = operation;
      if (extension.afterClose) {
        result.stage = extension.afterClose.stage;
        extension.afterClose.run(detail, self);
      }
      result.ok = true;
      delete result.stage;
      delete result.error;
    } catch (error) {
      result.ok = false;
      result.stage ??= initialState === "live" ? "kill" : "rm";
      result.error = error instanceof Error ? error.message : String(error);
    }
  }

  return { ok: results.every(result => result.ok), results };
}
