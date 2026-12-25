import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getBinDir } from "@superset/agent-setup/paths";
import { installRootFromExecPath } from "@superset/shared/install-bundle";

/** The first line is the desktop app's own marker, so the app may replace this file. */
const HEADER = `#!/bin/sh
# Superset bundled CLI shim v1
# standalone CLI
`;

/**
 * The agent wrappers get their token from `<app home>/bin/superset`. The desktop
 * app writes it; on a machine with only the CLI (`<root>/lib/node`,
 * `<root>/bin/superset`) the host does.
 */
export function installStandaloneCliShim(
	execPath = process.execPath,
	binDir = getBinDir(),
): void {
	const installedBin = join(
		installRootFromExecPath(execPath) ?? dirname(dirname(execPath)),
		"bin",
	);
	const cli = join(installedBin, "superset");
	if (!existsSync(cli) || !existsSync(join(installedBin, "superset-host")))
		return;
	const shim = join(binDir, "superset");
	const contents = `${HEADER}exec '${cli.replaceAll("'", `'\\''`)}' "$@"\n`;
	if (existsSync(shim)) {
		const current = readFileSync(shim, "utf8");
		if (current === contents || !current.startsWith(HEADER)) return;
	}
	mkdirSync(binDir, { recursive: true });
	writeFileSync(shim, contents, { mode: 0o755 });
}
