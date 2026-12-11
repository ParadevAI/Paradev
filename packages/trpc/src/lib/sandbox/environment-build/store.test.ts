import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db, dbWs } from "@superset/db/client";
import { environmentBuilds } from "@superset/db/schema";
import { getTableConfig } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../../test/stub";
import {
	finishedBuilds,
	IMAGE_VERSION_MARK,
	newWorkspaceTemplate,
	succeedBuild,
} from "./store";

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

const templateOf = async (sourceRef: string) => {
	await seed(sourceRef);
	return newWorkspaceTemplate("env");
};

test("a golden saved over the environment from an old-layout workspace has no template, so newer ones are not used for it", async () => {
	expect(await templateOf("envb-3")).toBeNull();
	expect(await templateOf("envb-5")).toBeNull();
});

test("a restored older golden, or a saved template drive, takes its own build's template; a golden no build made takes the newest sealed one", async () => {
	expect(await templateOf("envb-1")).toBe("tpl-1");
	expect(await templateOf("tpl-6")).toBe("tpl-6");
	expect(await templateOf("env-internal-release")).toBe("tpl-2");
});

test("the converter's image version marker is not a finished build, so it cannot lift a daily build pause", async () => {
	const columns = getTableConfig(environmentBuilds)
		.columns.map((column) => `${column.name} text`)
		.join(", ");
	await pg.exec(`
		DROP TABLE IF EXISTS environment_builds;
		CREATE TABLE environment_builds (${columns});
		INSERT INTO environment_builds (id, environment_id, status, workflow_run_id, started_at) VALUES
			('failed-1', 'env', 'failed', 'wrun_1', '2026-12-01T00:00:00Z'),
			('failed-2', 'env', 'failed', NULL, '2026-12-02T00:00:00Z'),
			('marker', 'env', 'succeeded', '${IMAGE_VERSION_MARK} run=abc123', '2026-12-03T00:00:00Z');
	`);
	const finished = await finishedBuilds("env", 3);
	expect(finished.map((build) => build.id)).toEqual(["failed-2", "failed-1"]);
});
