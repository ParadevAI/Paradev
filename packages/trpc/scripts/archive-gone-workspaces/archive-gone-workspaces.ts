/**
 * Archives v1 cloud workspaces that can never wake: Vercel reports their saved box gone, or its
 * snapshot deleted or expired. Each one is archived as the app's Delete does, by the system, so an
 * unarchive undoes it. Dry run by default. Run by hand only:
 *
 *   bun scripts/archive-gone-workspaces/archive-gone-workspaces.ts --project prj_… --database ep-… [--out DIR]
 *   bun scripts/archive-gone-workspaces/archive-gone-workspaces.ts … --apply (--ids FILE | --id ID...)
 *
 * The dry run writes the ids it would archive to DIR/archive-gone-<time>.ids.txt. --apply acts only on
 * the ids given with --ids (that file, once reviewed) or --id (repeatable, for a canary), and appends
 * each id to DIR/archive-gone-<time>.revert.txt as soon as it is archived.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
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
		ids: { type: "string" },
	},
});
const listed = [
	...(flags.id ?? []),
	...(flags.ids
		? readFileSync(flags.ids, "utf8").split(/\s+/).filter(Boolean)
		: []),
];
const notIds = listed.filter(
	(id) =>
		!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
);
if (notIds.length)
	throw new Error(`not workspace ids: ${notIds.slice(0, 5).join(" ")}`);
if (flags.apply && listed.length === 0)
	throw new Error("--apply needs the reviewed ids: --ids FILE or --id ID");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const revertFile = join(flags.out, `archive-gone-${stamp}.revert.txt`);
if (flags.apply) writeFileSync(revertFile, "");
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
			workspaceDrive: cloudWorkspaces.workspaceDrive,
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
	const archived = await archiveCloudWorkspace(
		row,
		{ kind: "system" },
		"snapshot_expired",
		{ from: ["asleep", "failed"], box: row.providerSandboxId },
	);
	if (archived) appendFileSync(revertFile, `${row.id}\n`);
	return { ...verdict, archived };
}

const candidates = await load(
	and(
		eq(cloudWorkspaces.version, 1),
		inArray(cloudWorkspaces.status, ["asleep", "failed"]),
		isNull(cloudWorkspaces.deletedAt),
		isNull(cloudWorkspaces.workspaceDrive),
		eq(cloudWorkspaces.provider, "vercel"),
		listed.length ? inArray(cloudWorkspaces.id, listed) : undefined,
	),
);
for (const id of listed) {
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
console.log(`v1 asleep or failed rows with no drive: ${candidates.length}`);
for (const [reason, n] of [...counts].sort())
	console.log(`  ${String(n).padStart(4)}  ${reason}`);
for (const r of results.filter((r) => "error" in r))
	console.log(`error ${r.id} ${"error" in r ? r.error : ""}`);

const gone = results.filter((r) => r.archive).map((r) => r.id);
if (!flags.apply) {
	const file = join(flags.out, `archive-gone-${stamp}.ids.txt`);
	writeFileSync(file, gone.map((id) => `${id}\n`).join(""));
	console.log(`would archive ${gone.length}; ids for --apply --ids: ${file}`);
	for (const id of gone) console.log(id);
} else {
	const archived = results
		.filter((r) => "archived" in r && r.archived)
		.map((r) => r.id);
	console.log(
		`archived ${archived.length} of ${gone.length}; ids to unarchive: ${revertFile}`,
	);
	for (const id of gone.filter((id) => !archived.includes(id)))
		console.log(`not archived (no longer asleep or failed on that box) ${id}`);
}
process.exitCode = counts.has("error") ? 1 : 0;
