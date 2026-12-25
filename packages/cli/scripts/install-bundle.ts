import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { installBundle, lockActivation } from "@superset/shared/install-bundle";
import { acquireInstallUpdateLock } from "@superset/shared/install-update-lock";

const [root, staged, version, mode, source] = process.argv.slice(2);
if (!root || !staged) throw new Error("Missing installation directory");
if (mode !== "--update" && existsSync(`${resolve(root)}.update-lock`))
	throw new Error(
		"Legacy update lock present. Stop the old updater before migrating.",
	);
const release =
	mode === "--update" ? undefined : acquireInstallUpdateLock(resolve(root));
try {
	const unlock = lockActivation(resolve(root));
	try {
		installBundle(
			resolve(root),
			resolve(staged),
			version || undefined,
			mode === "--update" ? { cliPid: Number(source) } : { legacy: source },
		);
	} finally {
		unlock();
	}
} finally {
	release?.();
}
