import { describe, expect, test } from "bun:test";
import { dbWs } from "@superset/db/client";
import { environmentBuilds } from "@superset/db/schema";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../../test/stub";
import { succeedBuild } from "./store";

const buildWrites: Record<string, unknown>[] = [];
const chain = (table?: unknown): unknown =>
	new Proxy(() => {}, {
		get: (_, key) => {
			if (key === "then") {
				return (resolve: (rows: unknown[]) => void) => resolve([{ id: "env" }]);
			}
			if (key === "set") {
				return (values: Record<string, unknown>) => {
					if (table === environmentBuilds) buildWrites.push(values);
					return chain(table);
				};
			}
			return (next?: unknown) => chain(key === "update" ? next : table);
		},
	});
stub(dbWs, { transaction: (run: (tx: unknown) => unknown) => run(chain()) });

const succeed = (templateSealed: boolean) =>
	succeedBuild({
		build: {
			id: "b1",
			environmentId: "env",
			organizationId: "org",
			primaryRepositoryId: "repo",
			repositoryIds: ["repo"],
			startedAt: new Date(),
		} as never,
		previousSourceRef: "old",
		goldenRef: "new",
		templateSealed,
	});

describe("succeedBuild", () => {
	test("a sealed template is kept, and a build with no template drive is never marked as having dropped one", async () => {
		buildWrites.length = 0;
		await succeed(true);
		await succeed(false);
		const [sealed, unsealed] = buildWrites;
		expect(sealed?.templateDeletedAt).toBeUndefined();
		expect(
			new PgDialect().sqlToQuery(unsealed?.templateDeletedAt as SQL).sql,
		).toBe(
			'case when "environment_builds"."template_drive" is not null then now() end',
		);
	});
});
