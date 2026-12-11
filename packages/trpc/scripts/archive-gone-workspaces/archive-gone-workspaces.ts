/**
 * Archives v1 cloud workspaces that can never wake: Vercel reports their stopped box's snapshot
 * deleted or expired. Each one is archived as the app's Delete does, by the system, so an
 * unarchive undoes it. Dry run by default. Run by hand only:
 *
 *   bun scripts/archive-gone-workspaces/archive-gone-workspaces.ts --project prj_… --database ep-… [--apply] [--out DIR] [--id ID]...
 *
 * --id (repeatable) limits the run to those workspaces, for a canary.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { Sandbox, Snapshot } from "@vercel/sandbox";
import { and, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { archiveCloudWorkspace } from "../../src/router/cloud-workspace/archive";
import { createConcurrencyLimit } from "../../src/router/cloud-workspace/concurrency-limit";
import {
	assertTargets,
	credentials,
	unlessMissing,
} from "../convert-environment/box";
import { type GoneVerdict, goneVerdict } from "./select";

const { values: flags } = parseArgs({
	options: {
		project: { type: "string" },
		database: { type: "string" },
		apply: { type: "boolean", default: false },
		out: { type: "string", default: "." },
		id: { type: "string", multiple: true },
	},
});
console.log(
	`${await assertTargets(flags.project, flags.database)}  ${flags.apply ? "--apply" : "dry run"}`,
);

const load = (where: SQL | undefined) =>
	db
		.select({
			id: cloudWorkspaces.id,
			organizationId: cloudWorkspaces.organizationId,
			status: cloudWorkspaces.status,
			version: cloudWorkspaces.version,
			deletedAt: cloudWorkspaces.deletedAt,
			provider: cloudWorkspaces.provider,
			providerSandboxId: cloudWorkspaces.providerSandboxId,
			sandboxSessionId: cloudWorkspaces.sandboxSessionId,
		})
		.from(cloudWorkspaces)
		.where(where);

/** Reads the row and asks Vercel again, so a row that woke or changed since the listing is kept. */
async function check(
	id: string,
): Promise<GoneVerdict & { archived?: boolean }> {
	const [row] = await load(eq(cloudWorkspaces.id, id));
	if (!row || row.provider !== "vercel")
		return { archive: false, reason: "not a vercel row" };
	const box = await unlessMissing(
		Sandbox.get({
			...credentials(),
			name: row.providerSandboxId,
			resume: false,
		}),
	);
	const snapshot = box?.currentSnapshotId
		? await unlessMissing(
				Snapshot.get({ ...credentials(), snapshotId: box.currentSnapshotId }),
			)
		: undefined;
	const verdict = goneVerdict(
		{
			...row,
			box: box && { status: box.status, snapshotId: box.currentSnapshotId },
			snapshot: snapshot && {
				status: snapshot.status,
				expiresAt: snapshot.expiresAt,
			},
		},
		Date.now(),
	);
	if (!verdict.archive || !flags.apply) return verdict;
	return {
		...verdict,
		archived: await archiveCloudWorkspace(
			row,
			{ kind: "system" },
			"snapshot_expired",
		),
	};
}

const candidates = await load(
	and(
		eq(cloudWorkspaces.version, 1),
		inArray(cloudWorkspaces.status, ["asleep", "failed"]),
		isNull(cloudWorkspaces.deletedAt),
		eq(cloudWorkspaces.provider, "vercel"),
		flags.id ? inArray(cloudWorkspaces.id, flags.id) : undefined,
	),
);
for (const id of flags.id ?? []) {
	if (!candidates.some((row) => row.id === id))
		console.log(`not a candidate ${id}`);
}
const limit = createConcurrencyLimit(8);
const results = await Promise.all(
	candidates.map(({ id }) =>
		limit(() =>
			check(id).then(
				(verdict) => ({ id, ...verdict }),
				(error: unknown) => ({
					id,
					archive: false,
					reason: "error",
					error: String(error).slice(0, 200),
				}),
			),
		),
	),
);

const counts = new Map<string, number>();
for (const r of results) counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
console.log(`v1 asleep or failed rows: ${candidates.length}`);
for (const [reason, n] of [...counts].sort())
	console.log(`  ${String(n).padStart(4)}  ${reason}`);
for (const r of results.filter((r) => "error" in r))
	console.log(`error ${r.id} ${"error" in r ? r.error : ""}`);

const gone = results.filter((r) => r.archive).map((r) => r.id);
if (!flags.apply) {
	console.log(`would archive ${gone.length}:`);
	for (const id of gone) console.log(id);
} else {
	const archived = results
		.filter((r) => "archived" in r && r.archived)
		.map((r) => r.id);
	const file = join(
		flags.out,
		`archive-gone-${new Date().toISOString().replace(/[:.]/g, "-")}.revert.txt`,
	);
	writeFileSync(file, archived.map((id) => `${id}\n`).join(""));
	console.log(
		`archived ${archived.length} of ${gone.length}; ids to unarchive: ${file}`,
	);
	for (const id of gone.filter((id) => !archived.includes(id)))
		console.log(`not archived (no longer live) ${id}`);
}
process.exitCode = counts.has("error") ? 1 : 0;
