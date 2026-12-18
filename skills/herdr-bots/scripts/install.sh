#!/usr/bin/env bash
set -euo pipefail

# Keep the logical path so a skill symlinked into a project stays project-local.
SCRIPT_DIR="$(CDPATH= cd -L -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -L)"

if ! command -v node >/dev/null 2>&1; then
  echo 'Error: Node.js >= 20 is required on PATH.' >&2
  exit 1
fi

export HERDR_BOTS_INSTALL_NAME="${HERDR_BOTS_INSTALL_NAME:-install.sh}"
exec node "$SCRIPT_DIR/install.mjs" "$@"
