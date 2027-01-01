// Dependency-free detection of bare `hc run <pi|agy|codex>` invocations.
// Used by the AGY MCP server (`agy-exec-mcp.mjs`).

function tokenBase(token) {
  const cleaned = String(token).trim().replace(/^["']|["']$/g, "");
  const parts = cleaned.split(/[\\/]/);
  const base = parts[parts.length - 1] || "";
  return base.toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/i, "");
}

function splitCommandSegments(command) {
  const segments = [];
  let tokens = [];
  let current = "";
  let quote = null;
  let hasToken = false;
  const pushToken = () => {
    if (hasToken) {
      tokens.push(current);
      current = "";
      hasToken = false;
    }
  };
  const pushSegment = () => {
    pushToken();
    if (tokens.length > 0) {
      segments.push(tokens);
      tokens = [];
    }
  };
  for (let index = 0; index < command.length; index += 1) {
    const ch = command[index];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === "\\" && quote === '"' && index + 1 < command.length && (command[index + 1] === '"' || command[index + 1] === "\\")) {
        current += command[index + 1];
        index += 1;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (ch === "\\" && index + 1 < command.length && /[\s"';&|]/.test(command[index + 1])) {
      current += command[index + 1];
      hasToken = true;
      index += 1;
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      pushSegment();
      continue;
    }
    if (/\s/.test(ch)) {
      pushToken();
      continue;
    }
    if (ch === ";") {
      pushSegment();
      continue;
    }
    if (ch === "|" || ch === "&") {
      if (command[index + 1] === ch) index += 1;
      pushSegment();
      continue;
    }
    current += ch;
    hasToken = true;
  }
  pushSegment();
  return segments;
}

function stripCommandWrappers(tokens) {
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) {
      index += 1;
      continue;
    }
    const base = tokenBase(token);
    if (base === "env") {
      index += 1;
      while (index < tokens.length && (tokens[index].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index]))) {
        index += 1;
      }
      continue;
    }
    if (base === "exec" || base === "nohup") {
      index += 1;
      continue;
    }
    break;
  }
  return tokens.slice(index);
}

function inlineShellCommand(tokens) {
  const argv = stripCommandWrappers(tokens);
  if (argv.length < 3) return null;
  const base = tokenBase(argv[0]);
  if (["sh", "bash", "zsh", "dash", "ksh"].includes(base)) {
    const flagIndex = argv.findIndex((token, index) => index > 0 && (token === "-c" || token === "--command" || /^-[A-Za-z]*c[A-Za-z]*$/.test(token)));
    if (flagIndex !== -1 && argv[flagIndex + 1]) return argv.slice(flagIndex + 1).join(" ");
  }
  if (base === "cmd") {
    const flagIndex = argv.findIndex((token, index) => index > 0 && ["/c", "/k"].includes(token.toLowerCase()));
    if (flagIndex !== -1 && argv[flagIndex + 1]) return argv.slice(flagIndex + 1).join(" ");
  }
  return null;
}

const HC_RUN_VALUE_OPTIONS = new Set(["--name", "--cwd", "--on", "--label", "--parent", "--timeout"]);

function hcRunTarget(runArgs) {
  let index = 0;
  while (index < runArgs.length) {
    const token = runArgs[index];
    if (token === "--") {
      index += 1;
      break;
    }
    if (token.startsWith("--")) {
      const flag = token.split("=", 1)[0];
      index += 1;
      if (!token.includes("=") && HC_RUN_VALUE_OPTIONS.has(flag)) index += 1;
      continue;
    }
    if (token.startsWith("-") && token.length > 1) {
      index += 1;
      continue;
    }
    break;
  }
  return runArgs.slice(index);
}

export function segmentLaunchesBareCli(tokens, depth = 0) {
  if (depth < 3) {
    const nested = inlineShellCommand(tokens);
    if (nested && isBareHcRunCli(nested, depth + 1)) return true;
  }
  const argv = stripCommandWrappers(tokens);
  if (argv.length === 0 || tokenBase(argv[0]) !== "hc") return false;
  let index = 1;
  while (index < argv.length && argv[index].startsWith("-")) index += 1;
  if (index >= argv.length || argv[index].toLowerCase() !== "run") return false;
  const target = stripCommandWrappers(hcRunTarget(argv.slice(index + 1)));
  if (target.length === 0) return false;
  return ["pi", "agy", "codex"].includes(tokenBase(target[0]));
}

export function isBareHcRunCli(command, depth = 0) {
  if (typeof command !== "string" || !command.trim()) return false;
  for (const segment of splitCommandSegments(command)) {
    if (segmentLaunchesBareCli(segment, depth)) return true;
  }
  return false;
}
