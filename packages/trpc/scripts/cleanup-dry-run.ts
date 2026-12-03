/**
 * The cleanup job's next run, with `dryRun`: reads production, writes and deletes nothing.
 * Guards besides `dryRun`: only the `readonly` database role; VERCEL_ENV is not production;
 * the SDK's stop, update, create and delete throw.
 *
 * Usage: DATABASE_URL=<readonly role> VERCEL_SANDBOX_TOKEN=… VERCEL_SANDBOX_TEAM_ID=… \
 *   VERCEL_SANDBOX_PROJECT_ID=… bun run packages/trpc/scripts/cleanup-dry-run.ts
 */
const url = new URL(process.env.DATABASE_URL || "postgres://none@x");
if (decodeURIComponent(url.username) !== "readonly") {
	console.error("DATABASE_URL must log in as the readonly role");
	process.exit(64);
}
process.env.VERCEL_ENV = "development";
process.env.SKIP_ENV_VALIDATION = "1";
const { Drive, Sandbox } = await import("@vercel/sandbox");
for (const [target, key] of [
	[Sandbox.prototype, "delete"],
	[Sandbox.prototype, "stop"],
	[Sandbox.prototype, "update"],
	[Sandbox, "create"],
	[Drive.prototype, "delete"],
	[Drive, "getOrCreate"],
] as const) {
	Object.defineProperty(target, key, {
		value: () => {
			throw new Error(`dry run reached ${key}`);
		},
	});
}
const INTERNAL_ORG = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const { db } = await import("@superset/db/client");
const { sql } = await import("drizzle-orm");
const rows = (r: unknown) =>
	((r as { rows?: unknown[] }).rows ?? r) as Record<string, unknown>[];
const [who] = rows(await db.execute(sql`select current_user as role`));
if (who?.role !== "readonly") throw new Error(`current_user is ${who?.role}`);

const credentials = {
	token: process.env.VERCEL_SANDBOX_TOKEN ?? "",
	teamId: process.env.VERCEL_SANDBOX_TEAM_ID ?? "",
	projectId: process.env.VERCEL_SANDBOX_PROJECT_ID ?? "",
};
const detail = new Map(
	(await (await Sandbox.list({ ...credentials, limit: 50 })).toArray()).map(
		(box) => [box.name, { status: box.status, tags: box.tags ?? {} }],
	),
);
const retention = await import("../src/router/cloud-workspace/retention");
const base = retention.defaultRetentionDeps;
const made = new Map<string, number>();
const seen = <T extends { name: string; createdAt: number }>(items: T[]) => {
	for (const item of items) made.set(item.name, item.createdAt);
	return items;
};
type Decision = { rule: string; name: string; action: string; reason?: string };
const decisions: Decision[] = [];
const result = await retention.reapCloudWorkspaceRetention({
	dryRun: true,
	deps: {
		...base,
		listSandboxes: async () => seen(await base.listSandboxes()),
		listDrives: async () => seen(await base.listDrives()),
		log: (line) => {
			if (!line.startsWith("[cleanup] {")) return console.log(line);
			const d = JSON.parse(line.slice(10)) as Decision;
			if (d.action === "delete") throw new Error("dry run logged a delete");
			decisions.push(d);
		},
	},
});

const boxOf = (name: string) => name.match(/\((.*)\)$/)?.[1] ?? name;
const iso = (name: string) => {
	const at = made.get(boxOf(name));
	return at ? new Date(at).toISOString() : "?";
};
const groups = new Map<string, Decision[]>();
for (const d of decisions) {
	const key = `${d.rule} | ${d.action} | ${d.reason}`;
	groups.set(key, [...(groups.get(key) ?? []), d]);
}
const report = [...groups.entries()].map(([key, items]) => {
	const oldest = [...items].sort(
		(a, b) =>
			(made.get(boxOf(a.name)) ?? Infinity) -
			(made.get(boxOf(b.name)) ?? Infinity),
	)[0];
	return {
		group: key,
		count: items.length,
		examples: items.slice(0, 5).map((d) => d.name),
		oldest: oldest ? `${oldest.name} ${iso(oldest.name)}` : null,
	};
});

const deleting = decisions.filter((d) => d.action === "would delete");
const goldens = deleting.filter(
	(d) =>
		d.rule === "rule3 boxes" &&
		(/^envb?-/.test(d.name) || detail.get(d.name)?.tags.org === INTERNAL_ORG),
);
const environmentsOf = new Map<string, string>();
if (goldens.length) {
	const names = goldens.map((d) => d.name);
	for (const row of rows(
		await db.execute(sql`
			select e.source_ref as name, e.name as env, e.archived_at is not null as archived, 'active' as how
			from environments e where e.source_ref = any(${sql.param(names)}::text[])
			union all
			select b.golden_ref, e.name, e.archived_at is not null, case when b.golden_deleted_at is null then 'kept by builds' else 'deleted by builds' end
			from environment_builds b join environments e on e.id = b.environment_id
			where b.golden_ref = any(${sql.param(names)}::text[])`),
	)) {
		environmentsOf.set(
			String(row.name),
			`${row.env} (${row.archived ? "archived" : "live"}, ${row.how})`,
		);
	}
}
console.log(
	JSON.stringify(
		{
			result,
			report,
			rule3GoldensOrInternal: goldens.map((d) => ({
				name: d.name,
				createdAt: iso(d.name),
				status: detail.get(d.name)?.status,
				org: detail.get(d.name)?.tags.org,
				environment: environmentsOf.get(d.name) ?? "no environment row",
			})),
			runningAmongDeletes: deleting
				.filter((d) =>
					["running", "pending"].includes(
						detail.get(boxOf(d.name))?.status ?? "",
					),
				)
				.map((d) => `${d.rule}: ${d.name}`),
		},
		null,
		2,
	),
);
process.exit(0);
