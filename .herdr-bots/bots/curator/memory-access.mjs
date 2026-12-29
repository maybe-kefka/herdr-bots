function botName(value) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value)) throw new Error("Expected a local Bot name.");
  return value.toLowerCase();
}

// Flags and roles can change ctx.bot. Only the launching session grants access.
function memoryCaller() {
  const ref = process.env.BOTS_CURRENT_BOT;
  if (ref === undefined) return { kind: "operator" };
  // The Harness separates a peer alias or path (possibly with a drive letter) at the last colon.
  const separator = ref.lastIndexOf(":");
  const bot = botName(ref.slice(separator + 1));
  if (separator !== -1) {
    const peer = ref.slice(0, separator);
    if (!peer || peer !== peer.trim() || /[\r\n]/.test(peer)) throw new Error("Invalid peer Bot identity.");
    return { kind: "external" };
  }
  return { kind: bot === "curator" ? "curator" : "bot", bot };
}

export function requireWorkspaceReader() {
  const { kind } = memoryCaller();
  if (kind !== "curator" && kind !== "operator") {
    throw new Error("Only curator can inspect workspace evidence in a Bot session.");
  }
}

export function requireMemoryWriter(ctx) {
  if (memoryCaller().kind !== "curator" || ctx.mode !== "rw" || ctx.bot !== "curator") {
    throw new Error("Only a curator session in rw mode can write memory.");
  }
}

export function privateStoreOwner(layer, bot) {
  const caller = memoryCaller();
  if (caller.kind === "external") {
    if (layer === "bot" || bot !== undefined) throw new Error("External Bots can only query shared memory.");
    return;
  }
  const target = bot === undefined ? caller.bot : botName(bot);
  if (caller.kind === "bot" && caller.bot !== target) throw new Error("Cannot read another Bot's memory.");
  if (layer === "bot" && !target) throw new Error("Specify a Bot for the private layer.");
  return target;
}
