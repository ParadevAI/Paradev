import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { getTableName, type SQL, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as cloudWorkspaceArchive from "../../router/cloud-workspace/archive";
import * as reap from "../../router/cloud-workspace/reap";
import * as environmentArchive from "../../router/environment/archive";
import * as deployment from "../sandbox/environment-build/deployment";
import { releaseDepartingMemberCloud } from "./releaseDepartingMemberCloud";

const ARCHIVED_AT = new Date("2026-11-20T00:00:00.000Z");
const dialect = new PgDialect();
let queries: Array<{ table: string; params: unknown[] }>;
let calls: string[];
let production: boolean;

stub(db, {
	select: () => ({
		from: (table: Table) => ({
			where: async (condition: SQL) => {
				queries.push({
					table: getTableName(table),
					params: dialect.sqlToQuery(condition).params,
				});
				return getTableName(table) === "cloud_workspaces"
					? [
							{ id: "ws-live", status: "awake", provider: "vercel" },
							{
								id: "ws-archived",
								status: "archived",
								provider: "vercel",
								deletedAt: ARCHIVED_AT,
							},
						]
					: [{ id: "env-1" }];
			},
		}),
	}),
});
stub(cloudWorkspaceArchive, {
	archiveCloudWorkspace: async (
		row: { id: string },
		actor: { kind: string },
		trigger: string,
	) => {
		calls.push(`archive ${row.id} ${actor.kind} ${trigger}`);
		return true;
	},
});
stub(reap, {
	requeueReapDelete: async (input: {
		cloudWorkspaceId: string;
		archivedAt: string;
	}) => {
		calls.push(`reap.delete ${input.cloudWorkspaceId} ${input.archivedAt}`);
	},
});
stub(environmentArchive, {
	archiveEnvironment: async (id: string) => {
		calls.push(`environment ${id}`);
		return true;
	},
});
stub(deployment, { isProductionDeployment: () => production });

describe("releaseDepartingMemberCloud", () => {
	beforeEach(() => {
		queries = [];
		calls = [];
		production = true;
	});

	test("archives the person's live workspaces, queues the delete again for those already archived, and archives their personal environments", async () => {
		await releaseDepartingMemberCloud("org-1", "user-1");

		expect(calls).toEqual([
			"archive ws-live system account_purge",
			`reap.delete ws-archived ${ARCHIVED_AT.toISOString()}`,
			"environment env-1",
		]);
		expect(queries).toEqual([
			{ table: "cloud_workspaces", params: ["org-1", "user-1"] },
			{ table: "environments", params: ["org-1", "personal", "user-1"] },
		]);
	});

	test("outside production it releases nothing", async () => {
		production = false;

		await releaseDepartingMemberCloud("org-1", "user-1");
		expect(calls).toEqual([]);
		expect(queries).toEqual([]);
	});
});
