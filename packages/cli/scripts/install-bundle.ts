import { resolve } from "node:path";
import { installBundle } from "@superset/shared/install-bundle";
import { acquireInstallUpdateLock } from "@superset/shared/install-update-lock";

const [root, staged, legacy] = process.argv.slice(2);
if (!root || !staged) throw new Error("Missing installation directory");
const release = acquireInstallUpdateLock(resolve(root));
try {
	installBundle(resolve(root), resolve(staged), legacy || undefined);
} finally {
	release();
}
