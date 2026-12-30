import { resolve } from "node:path";
import { submitCollabDelivery, type CollabReceipt, type CollabSubmission } from "./collab-transport.js";
import { hcGetDetail, listLocalTerminalDetails, type HcTerminalDetail, type TerminalGuard } from "./collab-terminal.js";

export { executeClose } from "./collab-close-core.js";
export { confirmCollabDelivery } from "./collab-transport.js";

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

export type ReplyReceipt = CollabReceipt & {
  ok: true;
  kind: "result" | "blocked";
  from: string;
  to: string;
  scope: string | null;
  files: string[];
};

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

export type SendReceipt = CollabReceipt & {
  ok: true;
  kind: "handoff" | "message";
  handoff: boolean;
  from: string;
  to: string;
  scope: string | null;
  files: string[];
  message: string;
};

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

export interface ReplyExtension {
  isProtected?: TerminalGuard;
  prepareReply?(reply: {
    self: HcTerminalDetail; target: HcTerminalDetail; kind: ReplyReceipt["kind"]; body: string;
  }): { prefix: string; submit: (submission: CollabSubmission) => CollabReceipt } | undefined;
}

export function executeReply(options: ReplyOptions, extension: ReplyExtension = {}): ReplyReceipt {
  const { kind, body } = resolveReplyBody(options);
  const self = currentSender();
  const rawTarget = options.to?.trim() || normalizeScope(self.labels.reply_to) || normalizeScope(self.labels.owner);
  if (!rawTarget) throw new Error("No reply target: pass --to or set labels.reply_to / labels.owner.");
  if (rawTarget.includes("/")) throw new Error(`Refusing remote reply target: ${rawTarget}`);
  const target = hcGetDetail(rawTarget);
  if (!target) throw new Error(`Reply target not found: ${rawTarget}`);
  if (target.address.includes("/")) throw new Error(`Refusing remote reply target: ${target.address}`);
  if (target.address === self.address) throw new Error(`Refusing to reply to self: ${target.address}`);
  if (extension.isProtected?.(target)) {
    throw new Error(`Refusing to reply to ${target.kind ?? "infrastructure"} terminal: ${target.address}`);
  }
  if (target.state !== "live") throw new Error(`Reply target ${target.address} is not live (state=${target.state}).`);
  const scope = normalizeScope(options.scope) ?? normalizeScope(self.labels.scope);
  const files = resolveFiles(options.files, options.cwd);
  const prepared = extension.prepareReply?.({ self, target, kind, body: appendRefs(body, files) });
  const content = (prepared?.prefix ?? "") + body;
  const message = envelope(kind === "blocked" ? "[BLOCKED]" : "[RESULT]", scope, content, files);
  const submit = prepared?.submit ?? submitCollabDelivery;
  const receipt = submit({ self, target, message, state: kind === "blocked" ? "blocked" : "replied" });
  return {
    ok: true,
    kind,
    from: self.address,
    to: target.address,
    scope,
    files,
    ...receipt,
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

function forbiddenError(token: string, target: HcTerminalDetail, isProtected?: TerminalGuard): Error {
  if (isProtected?.(target)) {
    return new Error(`Refusing to send to ${target.kind ?? "infrastructure"} terminal: ${target.address}`);
  }
  return new Error(
    `Permission denied: cannot send to ${describeTerminal(target)} matched by "${token}"; target is outside your collaboration boundary.`,
  );
}

export function executeSend(options: SendOptions, isProtected?: TerminalGuard): SendReceipt {
  const body = resolveSendBody(options);
  const token = options.target?.trim();
  if (!token) throw new Error("A target address, role, scope or name is required.");
  if (token.includes("/")) throw new Error(`Refusing remote target: ${token}`);
  const self = currentSender();
  if (token === self.address || token === self.name) throw new Error(`Refusing to send to self: ${token}`);

  const all = listLocalTerminalDetails();
  const byAddress = buildParentMap(all);
  byAddress.set(self.address, self);
  const allowed = all.filter(terminal => !isProtected?.(terminal) && canSend(self, terminal, byAddress));
  const globalByIdentity = (predicate: (terminal: HcTerminalDetail) => boolean) =>
    all.filter(terminal => terminal.address !== self.address && predicate(terminal));

  let target: HcTerminalDetail | null = null;
  const exact = all.find(terminal => terminal.address === token);
  if (exact) {
    if (exact.address === self.address) throw new Error(`Refusing to send to self: ${token}`);
    if (!allowed.includes(exact)) throw forbiddenError(token, exact, isProtected);
    target = exact;
  }
  if (!target) {
    const roleMatches = allowed.filter(terminal => terminal.labels.role === token);
    if (roleMatches.length) {
      target = selectMatch(token, roleMatches, "role");
    } else if (globalByIdentity(terminal => terminal.labels.role === token).length) {
      const candidates = globalByIdentity(terminal => terminal.labels.role === token);
      if (candidates.length === 1) throw forbiddenError(token, candidates[0], isProtected);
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
      if (globalMatches.length === 1) throw forbiddenError(token, globalMatches[0], isProtected);
      if (globalMatches.length > 1) {
        throw new Error(
          `Permission denied: "${token}" matches terminals outside your collaboration boundary (${globalMatches.map(describeTerminal).join(", ")}).`,
        );
      }
    }
  }
  if (!target) throw new Error(`No local terminal matches target "${token}".`);
  if (target.state !== "live") throw new Error(`Target ${describeTerminal(target)} is not live (state=${target.state}).`);

  const scope = normalizeScope(options.scope) ?? normalizeScope(self.labels.scope);
  const files = resolveFiles(options.files, options.cwd);
  const message = options.handoff
    ? envelope("[HANDOFF]", scope, body, files)
    : appendRefs(body, files);
  const managed = self.kind === "agent" || Boolean(self.labels.owner) || Boolean(self.labels.run) ||
    Boolean(self.labels.bot) || Boolean(self.labels.team) || Boolean(self.labels.role) || Boolean(process.env.BOTS_CURRENT_BOT);
  return {
    ok: true,
    kind: options.handoff ? "handoff" : "message",
    handoff: Boolean(options.handoff),
    from: self.address,
    to: target.address,
    scope,
    files,
    ...submitCollabDelivery({ self, target, message, state: managed ? "sent" : null }),
    message,
  };
}
