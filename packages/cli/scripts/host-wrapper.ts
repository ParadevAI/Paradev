import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Homebrew links to this wrapper from its own `bin/`, so it follows links to find the `lib/` beside its real path. */
export const HOST_WRAPPER = `#!/bin/sh
self="$0"
while [ -L "$self" ]; do
	target="$(readlink "$self")"
	case "$target" in
		/*) self="$target" ;;
		*) self="$(dirname "$self")/$target" ;;
	esac
done
ROOT="$(cd -P "$(dirname "$self")/.." && pwd)"
case "$ROOT" in
	*/.paradev-cli/releases/*) export HOST_MIGRATIONS_FOLDER="\${HOST_MIGRATIONS_FOLDER:-$ROOT/share/migrations}" ;;
esac
export NODE_PATH="$ROOT/lib/node_modules"
exec "$ROOT/lib/node" "$ROOT/lib/host-service.js" "$@"
`;

export function writeHostWrapper(binDir: string): void {
	const wrapperPath = join(binDir, "superset-host");
	writeFileSync(wrapperPath, HOST_WRAPPER, { mode: 0o755 });
	chmodSync(wrapperPath, 0o755);
}
