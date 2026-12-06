#!/usr/bin/env bash
# Apply Mode A hooks into a Cosmic checkout (sibling or absolute path).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
COSMIC="${1:-}"
if [[ -z "$COSMIC" ]]; then
  echo "Usage: $0 /path/to/Cosmic"
  echo "Example (Windows Git Bash): $0 /c/cosmic-world/Cosmic"
  exit 1
fi
if [[ ! -f "$COSMIC/src/main/java/net/server/Server.java" ]]; then
  echo "Not a Cosmic tree: missing Server.java under $COSMIC"
  exit 1
fi

DEST="$COSMIC/src/main/java/agent/modea"
mkdir -p "$DEST"
cp -v "$ROOT"/src/main/java/agent/modea/*.java "$DEST/"

SERVER="$COSMIC/src/main/java/net/server/Server.java"
MARKER="agent.modea.AgentControlPlane.start"
if grep -q "$MARKER" "$SERVER"; then
  echo "Server.java already has Mode A start hook - skipping patch."
else
  python3 - <<'PY' "$SERVER" "$ROOT/patches/Server.java.snippet.txt"
import sys
path, snippet_path = sys.argv[1], sys.argv[2]
src = open(path, encoding="utf-8").read()
snip = open(snippet_path, encoding="utf-8").read().rstrip() + "\n"
needle = '        log.info("Cosmic is now online after {} ms.", initDuration.toMillis());\n'
if needle not in src:
    raise SystemExit("Could not find Cosmic online log line to patch after")
if "AgentControlPlane.start" in src:
    raise SystemExit("already patched")
insertion = needle + "\n" + snip + "\n"
src = src.replace(needle, insertion, 1)
open(path, "w", encoding="utf-8", newline="\n").write(src)
print("Patched Server.java")
PY
fi

echo
echo "Done. Rebuild Cosmic (docker compose up --build, or mvnw package / IDE)."
echo "Then: curl http://127.0.0.1:8765/health"
echo "SDK:  cd packages/maple-sdk && npm test   (against mock) or npm run smoke -- --url http://127.0.0.1:8765"
