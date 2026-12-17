#!/usr/bin/env bash
set -euo pipefail

# Keep the logical path so a skill symlinked into a project stays project-local.
SCRIPT_DIR="$(CDPATH= cd -L -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -L)"
SKILL_DIR="${SCRIPT_DIR%/scripts}"
BUNDLE_PATH="$SCRIPT_DIR/bots.mjs"
PROJECT=""
BIN_DIR=""
GLOBAL=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --global) GLOBAL=true; shift ;;
    --home) PROJECT="${2:?missing value for --home}"; shift 2 ;;
    --bin-dir) BIN_DIR="${2:?missing value for --bin-dir}"; shift 2 ;;
    -h|--help)
      printf '%s\n' 'Usage: install.sh [--home <project> | --global] [--bin-dir <dir>]' \
        'Project skills link to <project>/.herdr-bots/bin/bots.' \
        'User skills and --global use ${HERDR_BOTS_BIN_DIR:-$HOME/.local/bin}/bots.'
      exit 0 ;;
    *) echo "install.sh: unknown option '$1'" >&2; exit 1 ;;
  esac
done

if [[ -n "$PROJECT" && "$GLOBAL" == true ]]; then
  echo 'install.sh: choose either --home or --global' >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]]; then
  echo 'Error: Node.js >= 20 is required on PATH.' >&2
  exit 1
fi
if [[ ! -f "$BUNDLE_PATH" ]]; then
  echo "Error: bundled CLI not found at $BUNDLE_PATH" >&2
  exit 1
fi

if [[ -z "$PROJECT" ]]; then
  ROOT="${SKILL_DIR%/skills/herdr-bots}"
  case "$ROOT" in
    "$HOME/.agents"|"$HOME/.claude"|"$HOME/.gemini"|"$HOME/.gemini/antigravity"|"$HOME/.codex"|"$HOME/.pi/agent")
      GLOBAL=true ;;
    "$SKILL_DIR") PROJECT="$PWD" ;;
    */.pi/agent) PROJECT="${ROOT%/.pi/agent}" ;;
    */.gemini/antigravity) PROJECT="${ROOT%/.gemini/antigravity}" ;;
    */.agents|*/.claude|*/.gemini|*/.codex) PROJECT="${ROOT%/*}" ;;
    *) PROJECT="$ROOT" ;;
  esac
fi

if [[ "$GLOBAL" == true ]]; then
  BIN_DIR="${BIN_DIR:-${HERDR_BOTS_BIN_DIR:-$HOME/.local/bin}}"
else
  [[ "$PROJECT" == /* ]] || PROJECT="$PWD/$PROJECT"
  PROJECT="${PROJECT%/}"
  PROJECT="${PROJECT%/.herdr-bots}"
  BIN_DIR="${BIN_DIR:-$PROJECT/.herdr-bots/bin}"
fi

[[ "$BIN_DIR" == /* ]] || BIN_DIR="$PWD/$BIN_DIR"
BIN_DIR="${BIN_DIR%/}"
chmod +x "$BUNDLE_PATH"
mkdir -p -- "$BIN_DIR"
if [[ "$BIN_DIR" == */.herdr-bots/bin ]]; then
  IGNORE="${BIN_DIR%/bin}/.gitignore"
  if [[ ! -f "$IGNORE" ]] || ! grep -Eq '^[[:space:]]*bin/[[:space:]]*$' "$IGNORE"; then
    if [[ -s "$IGNORE" && -n "$(tail -c 1 "$IGNORE")" ]]; then printf '\n' >> "$IGNORE"; fi
    printf 'bin/\n' >> "$IGNORE"
  fi
fi
ln -sfn "$BUNDLE_PATH" "$BIN_DIR/bots"
VERSION="$("$BIN_DIR/bots" --version)"
echo "Linked bots $VERSION: $BIN_DIR/bots -> $BUNDLE_PATH"

if [[ "$GLOBAL" == false && "$BIN_DIR" == "$PROJECT/.herdr-bots/bin" ]]; then
  echo "From $PROJECT run: ./.herdr-bots/bin/bots setup --with-console --with-coordinator"
  echo 'Launched agents can use bots directly. Use --global for an optional user-wide link.'
else
  printf 'Run %q --help or add %q to PATH.\n' "$BIN_DIR/bots" "$BIN_DIR"
fi
