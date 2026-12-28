import { resolve } from "node:path";
import { acquireInstallUpdateLock } from "@superset/shared/install-update-lock";
import {
	installRuntime,
	verifyBundle,
} from "@superset/shared/standalone-runtime";

const [root, staged, version] = process.argv.slice(2);
if (!root || !staged || !version)
	throw new Error("Missing installation directory");
await verifyBundle(resolve(staged), version);
const unlock = acquireInstallUpdateLock(resolve(root));
try {
	installRuntime(resolve(root), resolve(staged));
} finally {
	unlock();
}
