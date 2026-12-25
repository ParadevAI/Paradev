import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { installBundle } from "@superset/shared/install-bundle";
import { acquireInstallUpdateLock } from "@superset/shared/install-update-lock";

const [root, staged] = process.argv.slice(2);
if (!root || !staged) throw new Error("Missing installation directory");
if (existsSync(`${resolve(root)}.update-lock`))
	throw new Error(
		"Legacy update lock present. Stop the old updater before migrating.",
	);
const release = acquireInstallUpdateLock(resolve(root));
try {
	installBundle(resolve(root), resolve(staged));
} finally {
	release();
}
