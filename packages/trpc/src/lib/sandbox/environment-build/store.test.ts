import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db, dbWs } from "@superset/db/client";
import { environmentBuilds } from "@superset/db/schema";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../../test/stub";
import { currentTemplate, newWorkspaceTemplate, succeedBuild } from "./store";

const buildWrites: Record<string, unknown>[] = [];
const chain = (table?: unknown): unknown =>
	new Proxy(() => {}, {
		get: (_, key) => {
			if (key === "then") {
				return (resolve: (rows: unknown[]) => void) => resolve([{ id: "env" }]);
			}
			if (key === "set" && table === environmentBuilds) {
				return (values: Record<string, unknown>) => {
					buildWrites.push(values);
					return chain(table);
				};
			}
			return (next?: unknown) => chain(key === "update" ? next : table);
		},
	});
stub(dbWs, { transaction: (run: (tx: unknown) => unknown) => run(chain()) });

const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
stub(db, { select: local.select.bind(local) });

test("succeedBuild names the sealed template drive on the build", async () => {
	await succeedBuild({
		build: { environmentId: "env", repositoryIds: [], startedAt: new Date() },
		previousSourceRef: "old",
		goldenRef: "new",
		templateDrive: "tpl-env",
	} as never);
	expect(buildWrites).toEqual([
		expect.objectContaining({ status: "succeeded", templateDrive: "tpl-env" }),
	]);
});

async function seed(sourceRef: string) {
	await pg.exec(`
		DROP TABLE IF EXISTS environments, environment_builds;
		CREATE TABLE environments (id text, source_ref text);
		CREATE TABLE environment_builds (id text, environment_id text, status text, golden_ref text, template_drive text, template_deleted_at timestamptz, started_at timestamptz);
		INSERT INTO environments VALUES ('env', '${sourceRef}');
		INSERT INTO environment_builds VALUES
			('b1', 'env', 'succeeded', 'envb-1', 'tpl-1', NULL, '2026-12-01'),
			('b2', 'env', 'succeeded', 'envb-2', 'tpl-2', NULL, '2026-12-02'),
			('b3', 'env', 'succeeded', 'envb-3', NULL, NULL, '2026-12-03'),
			('b4', 'env', 'failed', NULL, 'tpl-4', NULL, '2026-12-04'),
			('b5', 'env', 'succeeded', 'envb-5', 'tpl-5', '2026-12-05', '2026-12-05'),
			('b6', 'env', 'succeeded', NULL, 'tpl-6', NULL, '2026-11-30');
	`);
}

test("currentTemplate is the newest sealed template, whatever golden the environment forks", async () => {
	await seed("envb-3");
	expect(await currentTemplate("env")).toBe("tpl-2");
});

test("a new workspace takes the template of the build that made the current golden; a golden no build made takes the newest sealed one", async () => {
	const of = async (sourceRef: string) => {
		await seed(sourceRef);
		return newWorkspaceTemplate("env");
	};
	expect(await of("envb-1")).toBe("tpl-1");
	expect(await of("envb-3")).toBeNull();
	expect(await of("envb-5")).toBeNull();
	expect(await of("tpl-6")).toBe("tpl-6");
	expect(await of("env-internal-release")).toBe("tpl-2");
});
