import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { getTableName, type SQL, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as cloudWorkspaceArchive from "../../router/cloud-workspace/archive";
import * as environmentArchive from "../../router/environment/archive";
import { releaseDepartingMemberCloud } from "./releaseDepartingMemberCloud";

const dialect = new PgDialect();
const queries: Array<{ table: string; sql: string; params: unknown[] }> = [];
const archived: string[] = [];

stub(db, {
	select: () => ({
		from: (table: Table) => ({
			where: async (condition: SQL) => {
				queries.push({
					table: getTableName(table),
					...dialect.sqlToQuery(condition),
				});
				return getTableName(table) === "cloud_workspaces"
					? [{ id: "ws-1", status: "awake" }]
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
		archived.push(`workspace ${row.id} ${actor.kind} ${trigger}`);
		return true;
	},
});
stub(environmentArchive, {
	archiveEnvironment: async (id: string) => {
		archived.push(`environment ${id}`);
		return true;
	},
});

describe("releaseDepartingMemberCloud", () => {
	test("archives the person's live workspaces and personal environments in that organization", async () => {
		await releaseDepartingMemberCloud("org-1", "user-1");

		expect(archived).toEqual([
			"workspace ws-1 system account_purge",
			"environment env-1",
		]);
		expect(queries.map((query) => [query.table, query.params])).toEqual([
			["cloud_workspaces", ["org-1", "user-1", "archived"]],
			["environments", ["org-1", "personal", "user-1"]],
		]);
	});
});
