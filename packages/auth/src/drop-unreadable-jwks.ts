import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { db } from "@superset/db/client";
import { jwkss } from "@superset/db/schema";
import { inArray, sql } from "drizzle-orm";
import {
	dropUnreadableJwks,
	type SigningKeyDatabase,
} from "./lib/unreadable-jwks";
import { auth } from "./server";

async function fetchNeonBranch(
	branchId: string,
	projectId: string,
): Promise<unknown> {
	const { stdout } = await promisify(execFile)("neonctl", [
		"branches",
		"get",
		branchId,
		"--project-id",
		projectId,
		"--output",
		"json",
	]);
	return JSON.parse(stdout);
}

const database: SigningKeyDatabase = {
	connectedBranchId: async () => {
		const { rows } = await db.execute<{ branch_id: string | null }>(
			sql`select current_setting('neon.branch_id', true) as branch_id`,
		);
		return rows[0]?.branch_id ?? null;
	},
	signingKeys: () =>
		db.select({ id: jwkss.id, privateKey: jwkss.privateKey }).from(jwkss),
	deleteSigningKeys: async (ids) => {
		await db.delete(jwkss).where(inArray(jwkss.id, ids));
	},
};

// A workspace's Neon branch inherits keys that its own BETTER_AUTH_SECRET cannot
// decrypt. Better Auth makes a new key when none is left.
async function main(): Promise<void> {
	const { secretConfig } = await auth.$context;
	const { branch, removed, total } = await dropUnreadableJwks({
		env: process.env,
		fetchNeonBranch,
		database,
		secret: secretConfig,
	});
	console.log(
		`Removed ${removed} of ${total} signing key(s) from Neon branch ${branch.name} (${branch.id})`,
	);
}

main()
	.then(() => process.exit(0))
	.catch((error) => {
		console.error("drop-unreadable-jwks failed:", error);
		process.exit(1);
	});
