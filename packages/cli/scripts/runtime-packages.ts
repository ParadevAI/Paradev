import { ACP_HARNESSES } from "@superset/host-service/acp-catalogue";

/**
 * Packages shipped beside the bundled host-service: native bindings, and
 * packages it loads or spawns from disk, which Bun cannot inline.
 */
export const RUNTIME_PACKAGES = [
	"better-sqlite3",
	"node-pty",
	"@parcel/watcher",
	"sharp",
	"@xterm/headless",
	...Object.values(ACP_HARNESSES).flatMap((harness) =>
		harness.adapter ? [harness.adapter] : [],
	),
];
