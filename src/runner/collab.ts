import { resolve } from "node:path";
import {
  inspectTaskWorker, recordTaskWorkerReply, taskWorkerContextFromEnv,
} from "../board/store/index.js";
import {
  hcGetDetail,
  hcSendMessage,
  INBOX_SEQ,
  incrementInboxSeq,
  isInfrastructureTerminal,
  listLocalTerminalDetails,
  parseSeq,
  PROGRESS_SEQ,
  updateProgressState,
  type HcTerminalDetail,
} from "./collab-hc.js";

export interface ReplyOptions {
  message?: string;
  result?: string;
  blocked?: string | boolean;
  files?: string[];
  to?: string;
  scope?: string;
  stdin?: string;
  cwd?: string;
}

export interface ReplyReceipt {
  ok: true;
  kind: "result" | "blocked";
  from: string;
  to: string;
  scope: string | null;
  files: string[];
  progressSeq: number;
  targetInboxSeq: number;
}

export interface SendOptions {
  target: string;
  positionalMessage?: string;
  message?: string;
  files?: string[];
  scope?: string;
  handoff?: boolean;
  stdin?: string;
  cwd?: string;
}

export interface SendReceipt {
  ok: true;
  kind: "handoff" | "message";
  handoff: boolean;
  from: string;
  to: string;
  scope: string | null;
  files: string[];
  progressSeq: number | null;
  targetInboxSeq: number;
  message: string;
}

function currentSender(): HcTerminalDetail {
  const terminalId = process.env.HC_TERMINAL_ID;
  if (!terminalId) throw new Error("HC_TERMINAL_ID is required to identify the sending terminal.");
  if (terminalId.includes("/")) throw new Error(`Refusing remote sender terminal: ${terminalId}`);
  const self = hcGetDetail(terminalId);
  if (!self) throw new Error(`Current terminal not found: ${terminalId}`);
  if (self.address.includes("/")) throw new Error(`Refusing remote sender terminal: ${self.address}`);
  return self;
}

function resolveFiles(files: string[] | undefined, cwd: string | undefined): string[] {
  const base = cwd ?? process.cwd();
  return (files ?? []).map(file => resolve(base, file));
}

function normalizeScope(value: string | undefined | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function cleanBody(raw: string | undefined): string {
  const body = (raw ?? "").replace(/\r\n/g, "\n").trim();
  if (!body) throw new Error("Message body cannot be empty.");
  return body;
}

function appendRefs(message: string, files: string[]): string {
  return files.reduce((acc, file) => `${acc} | ref=${file}`, message);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// 投递已经生效；标签同步仅作尽力更新，避免把成功投递报告成失败并诱发重复发送。
function bestEffortProgress(self: HcTerminalDetail, state: "replied" | "blocked" | "sent"): number {
  try {
    return updateProgressState(self.address, state);
  } catch (error) {
    const fallback = Math.max(parseSeq(self.labels[INBOX_SEQ]), parseSeq(self.labels[PROGRESS_SEQ]), 1);
    console.error(`Warning: message delivered, but updating sender progress labels failed; progress_seq=${fallback}: ${errorMessage(error)}`);
    return fallback;
  }
}

function bestEffortInbox(target: HcTerminalDetail): number {
  try {
    return incrementInboxSeq(target.address);
  } catch (error) {
    const fallback = parseSeq(target.labels[INBOX_SEQ]) + 1;
    console.error(`Warning: message delivered, but updating target inbox sequence failed; target_inbox_seq=${fallback}: ${errorMessage(error)}`);
    return fallback;
  }
}

function envelope(header: string, scope: string | null, body: string, files: string[]): string {
  const prefix = scope ? `${header} scope=${scope} | ` : `${header} `;
  return appendRefs(`${prefix}${body}`, files);
}

function resolveReplyBody(options: ReplyOptions): { kind: "result" | "blocked"; body: string } {
  const hasResult = options.result !== undefined;
  const hasBlocked = options.blocked !== undefined;
  if (hasResult && hasBlocked) throw new Error("Choose either --result or --blocked, not both.");
  const kind = hasBlocked ? "blocked" : "result";
  const flagText = hasResult ? options.result : typeof options.blocked === "string" ? options.blocked : undefined;
  const positional = options.message?.trim() ? options.message : undefined;
  if (options.stdin !== undefined && (flagText !== undefined || positional !== undefined)) {
    throw new Error("Provide the message once: either --stdin or inline text.");
  }
  if (flagText !== undefined && positional !== undefined) {
    throw new Error("Provide the message once: either the positional message or the flag value.");
  }
  return { kind, body: cleanBody(options.stdin ?? flagText ?? positional) };
}

export function executeReply(options: ReplyOptions): ReplyReceipt {
  const { kind, body } = resolveReplyBody(options);
  const self = currentSender();
  const workerContext = taskWorkerContextFromEnv(self.address);
  const rawTarget = options.to?.trim() || normalizeScope(self.labels.reply_to) || normalizeScope(self.labels.owner);
  if (!rawTarget) throw new Error("No reply target: pass --to or set labels.reply_to / labels.owner.");
  if (rawTarget.includes("/")) throw new Error(`Refusing remote reply target: ${rawTarget}`);
  const target = hcGetDetail(rawTarget);
  if (!target) throw new Error(`Reply target not found: ${rawTarget}`);
  if (target.address.includes("/")) throw new Error(`Refusing remote reply target: ${target.address}`);
  if (target.address === self.address) throw new Error(`Refusing to reply to self: ${target.address}`);
  if (isInfrastructureTerminal(target)) {
    throw new Error(`Refusing to reply to ${target.kind ?? "infrastructure"} terminal: ${target.address}`);
  }
  if (target.state !== "live") throw new Error(`Reply target ${target.address} is not live (state=${target.state}).`);
  const workerBinding = inspectTaskWorker(workerContext);
  if (workerBinding) {
    const starter = workerBinding.worker.reportToTerminalId?.trim();
    if (!starter) throw new Error("Worker binding has no starter report target; refusing to report.");
    if (starter !== target.address) {
      throw new Error(`Worker may only report [RESULT]/[BLOCKED] to its starter (${starter}).`);
    }
  }
  const scope = normalizeScope(options.scope) ?? normalizeScope(self.labels.scope);
  const files = resolveFiles(options.files, options.cwd);
  const message = envelope(kind === "blocked" ? "[BLOCKED]" : "[RESULT]", scope, body, files);
  hcSendMessage(target.address, message);
  const progressSeq = bestEffortProgress(self, kind === "blocked" ? "blocked" : "replied");
  const targetInboxSeq = bestEffortInbox(target);
  try {
    recordTaskWorkerReply(workerContext, kind, body);
  } catch {
    // Delivery already succeeded; timeline persistence must not change the report path.
  }
  return {
    ok: true,
    kind,
    from: self.address,
    to: target.address,
    scope,
    files,
    progressSeq,
    targetInboxSeq,
  };
}

function resolveSendBody(options: SendOptions): string {
  const positional = options.positionalMessage?.trim() ? options.positionalMessage : undefined;
  const option = options.message?.trim() ? options.message : undefined;
  if (options.stdin !== undefined && (positional !== undefined || option !== undefined)) {
    throw new Error("Provide the message once: either --stdin or inline text.");
  }
  if (positional !== undefined && option !== undefined) {
    throw new Error("Provide the message once: either the positional message or --message.");
  }
  return cleanBody(options.stdin ?? option ?? positional);
}

function describeTerminal(terminal: HcTerminalDetail): string {
  return `${terminal.address} (${terminal.name ?? "-"}, scope=${terminal.labels.scope ?? "-"})`;
}

function buildParentMap(terminals: HcTerminalDetail[]): Map<string, HcTerminalDetail> {
  const map = new Map<string, HcTerminalDetail>();
  for (const terminal of terminals) map.set(terminal.address, terminal);
  return map;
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

function canSend(sender: HcTerminalDetail, target: HcTerminalDetail, byAddress: Map<string, HcTerminalDetail>): boolean {
  if (target.address === sender.address) return false;
  if (isInfrastructureTerminal(target)) return false;
  if (target.labels.owner === sender.address || target.parent === sender.address) return true;
  if (isAncestor(sender.address, target, byAddress)) return true;
  if (sender.labels.owner === target.address || sender.labels.owner === target.name) return true;
  const replyTo = sender.labels.reply_to;
  if (replyTo && (replyTo === target.address || replyTo === target.name)) return true;
  return Boolean(sender.labels.run && target.labels.run && sender.labels.run === target.labels.run);
}

function ambiguousError(token: string, matches: HcTerminalDetail[]): Error {
  const candidates = matches.map(describeTerminal).join(", ");
  return new Error(`Ambiguous target "${token}" matches multiple live terminals: ${candidates}. Use an exact address.`);
}

function selectMatch(token: string, matches: HcTerminalDetail[], category: string): HcTerminalDetail | null {
  if (!matches.length) return null;
  const live = matches.filter(match => match.state === "live");
  if (live.length > 1) throw ambiguousError(token, live);
  if (live.length === 1) return live[0];
  if (matches.length === 1) return matches[0];
  throw new Error(`No live terminal matches ${category} "${token}": ${matches.map(describeTerminal).join(", ")}.`);
}

function forbiddenError(token: string, target: HcTerminalDetail): Error {
  if (isInfrastructureTerminal(target)) {
    return new Error(`Refusing to send to ${target.kind ?? "infrastructure"} terminal: ${target.address}`);
  }
  return new Error(
    `Permission denied: cannot send to ${describeTerminal(target)} matched by "${token}"; target is outside your collaboration boundary.`,
  );
}

export function executeSend(options: SendOptions): SendReceipt {
  const body = resolveSendBody(options);
  const token = options.target?.trim();
  if (!token) throw new Error("A target address, role, scope or name is required.");
  if (token.includes("/")) throw new Error(`Refusing remote target: ${token}`);
  const self = currentSender();
  if (token === self.address || token === self.name) throw new Error(`Refusing to send to self: ${token}`);

  const all = listLocalTerminalDetails();
  const byAddress = buildParentMap(all);
  byAddress.set(self.address, self);
  const allowed = all.filter(terminal => canSend(self, terminal, byAddress) && terminal.address !== self.address);
  const globalByIdentity = (predicate: (terminal: HcTerminalDetail) => boolean) =>
    all.filter(terminal => terminal.address !== self.address && predicate(terminal));

  let target: HcTerminalDetail | null = null;
  const exact = all.find(terminal => terminal.address === token);
  if (exact) {
    if (exact.address === self.address) throw new Error(`Refusing to send to self: ${token}`);
    if (isInfrastructureTerminal(exact)) {
      throw new Error(`Refusing to send to ${exact.kind ?? "infrastructure"} terminal: ${exact.address}`);
    }
    if (!canSend(self, exact, byAddress)) throw forbiddenError(token, exact);
    target = exact;
  }
  if (!target) {
    const roleMatches = allowed.filter(terminal => terminal.labels.role === token);
    if (roleMatches.length) {
      target = selectMatch(token, roleMatches, "role");
    } else if (globalByIdentity(terminal => terminal.labels.role === token).length) {
      const candidates = globalByIdentity(terminal => terminal.labels.role === token);
      if (candidates.length === 1) throw forbiddenError(token, candidates[0]);
      const permittedNames = allowed.map(terminal => terminal.address);
      throw new Error(
        `Permission denied: role "${token}" matches terminals outside your collaboration boundary (${candidates.map(describeTerminal).join(", ")}); permitted: ${permittedNames.join(", ") || "none"}.`,
      );
    }
  }
  if (!target) {
    const identity = (terminal: HcTerminalDetail) => terminal.labels.scope === token || terminal.name === token;
    const matches = allowed.filter(identity);
    if (matches.length) {
      target = selectMatch(token, matches, "scope or name");
    } else {
      const globalMatches = globalByIdentity(identity);
      if (globalMatches.length === 1) throw forbiddenError(token, globalMatches[0]);
      if (globalMatches.length > 1) {
        throw new Error(
          `Permission denied: "${token}" matches terminals outside your collaboration boundary (${globalMatches.map(describeTerminal).join(", ")}).`,
        );
      }
    }
  }
  if (!target) throw new Error(`No local terminal matches target "${token}".`);
  if (isInfrastructureTerminal(target)) {
    throw new Error(`Refusing to send to ${target.kind ?? "infrastructure"} terminal: ${target.address}`);
  }
  if (target.state !== "live") throw new Error(`Target ${describeTerminal(target)} is not live (state=${target.state}).`);

  const scope = normalizeScope(options.scope) ?? normalizeScope(self.labels.scope);
  const files = resolveFiles(options.files, options.cwd);
  const message = options.handoff
    ? envelope("[HANDOFF]", scope, body, files)
    : appendRefs(body, files);
  hcSendMessage(target.address, message);
  const targetInboxSeq = bestEffortInbox(target);
  const managed = self.kind === "agent" || Boolean(self.labels.owner) || Boolean(self.labels.run) ||
    Boolean(self.labels.bot) || Boolean(self.labels.team) || Boolean(self.labels.role) || Boolean(process.env.BOTS_CURRENT_BOT);
  const progressSeq = managed ? bestEffortProgress(self, "sent") : null;
  return {
    ok: true,
    kind: options.handoff ? "handoff" : "message",
    handoff: Boolean(options.handoff),
    from: self.address,
    to: target.address,
    scope,
    files,
    progressSeq,
    targetInboxSeq,
    message,
  };
}
