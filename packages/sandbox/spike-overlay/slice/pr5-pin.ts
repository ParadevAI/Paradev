// Pin proof on the Neon branch in NEON_BRANCH only, never a default or primary branch. Steps: goldens | proof | cleanup.
// The branch connection string is fetched at run time and held in memory only.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const PLACEHOLDER_DB = "postgresql://test:test@localhost:5432/test";
process.env.DATABASE_URL = PLACEHOLDER_DB;
process.env.DATABASE_URL_UNPOOLED = PLACEHOLDER_DB;

const PROJECT = process.env.NEON_PROJECT as string;
const BRANCH = process.env.NEON_BRANCH as string;
const BRANCH_NAME = process.env.NEON_BRANCH_NAME as string;
const PR5 = process.env.PR5 as string;
const OUT = process.env.OUT as string;
const STATE = `${OUT}/pin-state.json`;
const IMAGE = "superset-hostsvc:release-424974897a1a";
const BUNDLE = "424974897a1a1a4ac9a4334843b08d920382ac0b224e697c95bdc2a9ef8d28bd";
const P = "ovl-slice-p1";
const U = "ovl-slice-p2";
const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(st, null, 1));
const out = (o: object) =>
	console.log(JSON.stringify({ step: process.argv[2], at: new Date().toISOString(), ...o }));
const { Sandbox, Snapshot } = await import(`${PR5}/node_modules/@vercel/sandbox`);
const creds = {
	token: process.env.VERCEL_SANDBOX_TOKEN,
	teamId: process.env.VERCEL_SANDBOX_TEAM_ID,
	projectId: process.env.VERCEL_SANDBOX_PROJECT_ID,
};
const exists = async (name: string) => {
	try {
		await Sandbox.get({ ...creds, name, resume: false });
		return true;
	} catch (e) {
		if (/not.?found|404/i.test(String(e))) return false;
		throw e;
	}
};
const snapshotExists = async (snapshotId: string) => {
	try {
		const s = await Snapshot.get({ ...creds, snapshotId });
		return s.status !== "deleted";
	} catch (e) {
		if (/not.?found|404/i.test(String(e))) return false;
		throw e;
	}
};

async function neon(path: string) {
	const r = await fetch(`https://console.neon.tech/api/v2/projects/${PROJECT}${path}`, {
		headers: { authorization: `Bearer ${process.env.NEON_API_KEY}`, accept: "application/json" },
	});
	if (!r.ok) throw new Error(`neon ${path.split("?")[0]} ${r.status}`);
	return r.json();
}

async function branchUri(): Promise<string> {
	const { branch } = await neon(`/branches/${BRANCH}`);
	if (branch.id !== BRANCH || branch.name !== BRANCH_NAME || branch.default || branch.primary)
		throw new Error("not the ovl-slice-pr5-migration branch");
	const { endpoints } = await neon(`/branches/${BRANCH}/endpoints`);
	const rw = endpoints.find((e: { type: string }) => e.type === "read_write");
	if (!rw || rw.branch_id !== BRANCH) throw new Error("no read-write endpoint on the branch");
	const { uri } = await neon(
		`/connection_uri?branch_id=${BRANCH}&endpoint_id=${rw.id}&database_name=neondb&role_name=neondb_owner&pooled=false`,
	);
	if (new URL(uri).hostname.split(".")[0] !== rw.id) throw new Error("uri host is not the branch endpoint");
	out({ branch: branch.id, name: branch.name, default: branch.default, endpoint: rw.id });
	return uri;
}

switch (process.argv[2]) {
	case "goldens": {
		for (const name of [P, U]) {
			if (st[name]) continue;
			let prev: string | undefined;
			if (await exists(name)) {
				prev = undefined;
			} else {
			const box = await Sandbox.create({ ...creds, name, image: IMAGE, region: "sfo1", persistent: true, snapshotExpiration: 86400_000, keepLastSnapshots: { count: 1 }, timeout: 10 * 60_000, resources: { vcpus: 2 }, tags: { spike: "ovl-slice" } });
			prev = box.currentSnapshotId;
			await box.stop();
			}
			for (let i = 0; i < 120 && !st[name]; i++) {
				const b = await Sandbox.get({ ...creds, name, resume: false });
				if (b.currentSnapshotId && b.currentSnapshotId !== prev && b.status === "stopped") st[name] = b.currentSnapshotId;
				else await Bun.sleep(2000);
			}
			if (!st[name]) throw new Error(`no snapshot for ${name}`);
			save();
			out({ golden: name, snapshot: Boolean(st[name]) });
		}
		break;
	}
	case "proof": {
		if (!st[P] || !st[U]) throw new Error("run goldens first");
		const uri = await branchUri();
		const migrate = Bun.spawnSync(["bunx", "drizzle-kit", "migrate"], {
			cwd: `${PR5}/packages/db`,
			env: { ...process.env, DATABASE_URL: uri, DATABASE_URL_UNPOOLED: uri },
		});
		out({ migrate: migrate.exitCode, tail: (migrate.stdout.toString() + migrate.stderr.toString()).trim().split("\n").slice(-3) });
		if (migrate.exitCode !== 0) throw new Error("migrate failed");

		process.env.DATABASE_URL = uri;
		process.env.DATABASE_URL_UNPOOLED = uri;
		process.env.VERCEL_ENV = "production";
		const { db } = await import(`${PR5}/packages/db/src/client.ts`);
		const { sql } = await import(`${PR5}/packages/db/node_modules/drizzle-orm`);
		const store = await import(`${PR5}/packages/trpc/src/lib/sandbox/environment-build/store.ts`);
		const { goldensToDelete } = await import(`${PR5}/packages/trpc/src/lib/sandbox/environment-build/policy.ts`);
		const { pruneGoldens } = await import(`${PR5}/packages/trpc/src/lib/sandbox/environment-build/prune.ts`);

		const [m] = (await db.execute(sql`select count(*)::int as n, (select count(*)::int from information_schema.columns where table_name='cloud_workspaces' and column_name in ('golden_ref','golden_snapshot_id')) as cols from drizzle.__drizzle_migrations`)).rows;
		out({ migrations: m.n, new_columns: m.cols });
		if (m.cols !== 2) throw new Error("0211 not applied");

		const [pick] = (await db.execute(sql`select w.id as ws, e.id as env, e.organization_id as org from cloud_workspaces w join environments e on e.id = w.environment_id where w.status <> 'archived' order by w.created_at desc limit 1`)).rows;
		const before = await store.undeletedGoldens(pick.env, true);
		const pinnedBefore = await store.pinnedGoldenRefs(pick.env);
		out({ image_pool_before: before.length, pinned_before: pinnedBefore.size });
		if (before.length || pinnedBefore.size) throw new Error("the image pool is not empty");

		const now = Date.now();
		const rows = [
			{ ref: "ovl-slice-fake-active", snap: "snap_fake_a" },
			{ ref: "ovl-slice-fake-k1", snap: "snap_fake_k1" },
			{ ref: "ovl-slice-fake-k2", snap: "snap_fake_k2" },
			{ ref: P, snap: st[P] },
			{ ref: U, snap: st[U] },
		];
		for (const [i, r] of rows.entries()) {
			const at = new Date(now - (i + 1) * 3600_000).toISOString();
			await db.execute(sql`insert into environment_builds (environment_id, organization_id, status, trigger, kind, repository_ids, golden_ref, golden_snapshot_id, bundle_sha, image_digest, started_at, finished_at) values (${pick.env}, ${pick.org}, 'succeeded', 'release', 'fresh', '{}', ${r.ref}, ${r.snap}, ${BUNDLE}, 'sha256:ovl-slice', ${at}, ${at})`);
		}
		await db.execute(sql`update cloud_workspaces set golden_ref = ${P}, golden_snapshot_id = ${st[P]} where id = ${pick.ws}`);

		const goldens = await store.undeletedGoldens(pick.env, true);
		const pinned = await store.pinnedGoldenRefs(pick.env);
		const unpinned = goldensToDelete(goldens, rows[0].ref).map((g: { goldenRef: string }) => g.goldenRef);
		const withPin = goldensToDelete(goldens, rows[0].ref, pinned).map((g: { goldenRef: string }) => g.goldenRef);
		out({ pool: goldens.map((g: { goldenRef: string }) => g.goldenRef), pinned: [...pinned], stale_without_pin: unpinned, stale_with_pin: withPin });
		if (JSON.stringify(withPin) !== JSON.stringify([U])) throw new Error("refusing: stale set is not exactly the unpinned golden");

		await pruneGoldens({ id: pick.env, sourceRef: rows[0].ref }, true);

		const marks = (await db.execute(sql`select golden_ref, golden_deleted_at is not null as deleted from environment_builds where environment_id = ${pick.env} and golden_ref like 'ovl-slice-%' order by started_at desc`)).rows;
		out({
			after: {
				[P]: { box: await exists(P), snapshot: await snapshotExists(st[P]) },
				[U]: { box: await exists(U), snapshot: await snapshotExists(st[U]) },
				marks,
			},
		});
		break;
	}
	case "cleanup": {
		for (const name of [P, U]) {
			try {
				await (await Sandbox.get({ ...creds, name, resume: false })).delete({ deleteOrphanSnapshots: true });
				out({ deleted: name });
			} catch (e) {
				out({ skip: name, why: String(e).slice(0, 80) });
			}
			if (st[name] && (await snapshotExists(st[name]))) {
				await (await Snapshot.get({ ...creds, snapshotId: st[name] })).delete();
				out({ deleted_snapshot_of: name });
			}
		}
		out({ left: { [P]: await exists(P), [U]: await exists(U), snapP: st[P] ? await snapshotExists(st[P]) : false, snapU: st[U] ? await snapshotExists(st[U]) : false } });
		break;
	}
}
process.exit(0);
