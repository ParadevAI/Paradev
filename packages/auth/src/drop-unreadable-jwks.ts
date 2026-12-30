import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { db } from "@superset/db/client";
import { jwkss } from "@superset/db/schema";
import { inArray, sql } from "drizzle-orm";
import {
	assertWorkspaceBranch,
	type NeonBranch,
	unreadableJwkIds,
} from "./lib/unreadable-jwks";
import { auth } from "./server";

/**
 * A workspace's Neon branch inherits production's signing keys, which this
 * workspace's BETTER_AUTH_SECRET cannot decrypt. Better Auth makes a new key
 * when none is left.
 */
async function dropUnreadableJwks(): Promise<void> {
	if (process.env.NODE_ENV !== "development") {
		throw new Error(
			"drop-unreadable-jwks is local-dev only; run with NODE_ENV=development",
		);
	}
	const branchId = process.env.NEON_BRANCH_ID;
	const projectId = process.env.NEON_PROJECT_ID;
	if (!branchId || !projectId) {
		throw new Error("NEON_BRANCH_ID and NEON_PROJECT_ID are required");
	}

	const connected = await db.execute<{ branch_id: string | null }>(
		sql`select current_setting('neon.branch_id', true) as branch_id`,
	);
	const { stdout } = await promisify(execFile)("neonctl", [
		"branches",
		"get",
		branchId,
		"--project-id",
		projectId,
		"--output",
		"json",
	]);
	const branch: NeonBranch & { name: string } = JSON.parse(stdout);
	assertWorkspaceBranch(connected.rows[0]?.branch_id ?? null, branch);

	const keys = await db
		.select({ id: jwkss.id, privateKey: jwkss.privateKey })
		.from(jwkss);
	const { secretConfig } = await auth.$context;
	const ids = await unreadableJwkIds(keys, secretConfig);
	if (ids.length > 0) await db.delete(jwkss).where(inArray(jwkss.id, ids));

	console.log(
		`Removed ${ids.length} of ${keys.length} signing key(s) from Neon branch ${branch.name} (${branch.id})`,
	);
}

dropUnreadableJwks()
	.then(() => process.exit(0))
	.catch((error) => {
		console.error("drop-unreadable-jwks failed:", error);
		process.exit(1);
	});
