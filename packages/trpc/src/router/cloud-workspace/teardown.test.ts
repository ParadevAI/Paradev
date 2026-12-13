import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { cloudWorkspaces, environmentBuilds } from "@superset/db/schema";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as sandbox from "../../lib/sandbox";
import { anyOf, namedDrives, teardownBox } from "./teardown";

let calls: string[] = [];
let production = true;
let driveAttached = false;
let named: string[] = [];
let movedAt: number | undefined;
/** Goldens environment_builds keeps, by whether their environment is archived. */
let kept: Array<{ name: string; environmentArchived: boolean }> = [];
let templates: Array<{
	name: string;
	failed?: boolean;
	deleted?: boolean;
	environmentArchived?: boolean;
}> = [];
const render = (where: Parameters<PgDialect["sqlToQuery"]>[0]) =>
	new PgDialect().sqlToQuery(where).sql;

stub(db, {
	select: () => ({
		from: (table: unknown) =>
			table === environmentBuilds
				? {
						innerJoin: () => ({
							where: async (where: Parameters<PgDialect["sqlToQuery"]>[0]) => {
								const sql = render(where);
								if (sql.includes('"template_drive"')) {
									return templates
										.filter(
											(row) =>
												!(row.failed && sql.includes('"status" = $')) &&
												!(
													row.deleted &&
													sql.includes('"template_deleted_at" is null')
												) &&
												!(
													row.environmentArchived &&
													sql.includes('"archived_at" is null')
												),
										)
										.map(({ name }) => ({ name }));
								}
								const live =
									sql.includes('"golden_deleted_at" is null') &&
									sql.includes('"archived_at" is null');
								return kept
									.filter((golden) => !live || !golden.environmentArchived)
									.map(({ name }) => ({ name }));
							},
						}),
					}
				: { where: async () => named.map((name) => ({ name })) },
	}),
});
stub(sandbox, {
	stopSandbox: async (name: string) => {
		calls.push(`stop:${name}`);
		return { sessionId: null };
	},
	deleteSandbox: async (name: string) => {
		if (!production) return false;
		calls.push(`delete:${name}`);
		return true;
	},
	sandboxMovedAt: async () => movedAt,
	waitForDriveDetached: async (name: string) => {
		calls.push(`detached:${name}`);
		return !driveAttached;
	},
	deleteDrive: async (name: string) => {
		calls.push(`delete:${name}`);
		return true;
	},
});

beforeEach(() => {
	calls = [];
	movedAt = undefined;
	named = [];
	kept = [];
	templates = [];
});

test("namedDrives: a template drive is named only by a build that succeeded, has not deleted it, in a live environment", async () => {
	templates = [
		{ name: "tpl-live" },
		{ name: "tpl-failed", failed: true },
		{ name: "tpl-deleted", deleted: true },
		{ name: "tpl-archived", environmentArchived: true },
	];
	expect(await namedDrives(templates.map((row) => row.name))).toEqual(
		new Set(["tpl-live"]),
	);
});

describe("teardownBox", () => {
	test("deletes a box no row names", async () => {
		expect(await teardownBox("ws-old")).toBe(true);
		expect(calls).toEqual(["delete:ws-old"]);
	});

	test("deletes a workspace's drive after its box, once the box has let go of it", async () => {
		expect(await teardownBox("ws-old", "drive-ws-old")).toBe(true);
		expect(calls).toEqual([
			"delete:ws-old",
			"detached:drive-ws-old",
			"delete:drive-ws-old",
		]);
	});

	test("reports a drive its box still holds as not deleted", async () => {
		driveAttached = true;
		try {
			expect(await teardownBox("ws-old", "drive-ws-old")).toBe(false);
		} finally {
			driveAttached = false;
		}
		expect(calls).toEqual(["delete:ws-old", "detached:drive-ws-old"]);
	});

	test("keeps a box a move tagged after the listing, until the rollback window ends", async () => {
		movedAt = Date.now() - 1000;
		expect(await teardownBox("ws-saved")).toBe(false);
		movedAt = Date.now() - 15 * 24 * 60 * 60 * 1000;
		expect(await teardownBox("ws-saved")).toBe(true);
		expect(calls).toEqual(["delete:ws-saved"]);
	});

	test("keeps a box a row names", async () => {
		named = ["ws-old"];
		expect(await teardownBox("ws-old")).toBe(false);
		expect(calls).toEqual([]);
	});

	test("keeps an older golden a live environment's builds keep, and deletes the same golden of an archived environment", async () => {
		kept = [{ name: "envb-kept", environmentArchived: false }];
		expect(await teardownBox("envb-kept")).toBe(false);
		kept = [{ name: "envb-kept", environmentArchived: true }];
		expect(await teardownBox("envb-kept")).toBe(true);
		expect(calls).toEqual(["delete:envb-kept"]);
	});

	test("outside production it stops and deletes nothing, and reports nothing deleted", async () => {
		production = false;
		try {
			expect(await teardownBox("ws-old", "drive-ws-old")).toBe(false);
		} finally {
			production = true;
		}
		expect(calls).toEqual([]);
	});
});

test("a name list goes to SQL as one array parameter, whatever its length", () => {
	const names = Array.from({ length: 5000 }, (_, i) => `ws-${i}`);
	const query = new PgDialect().sqlToQuery(
		anyOf(cloudWorkspaces.providerSandboxId, names),
	);
	expect(query.params).toEqual([names]);
	expect(query.sql).toContain("= any($1::text[])");
});
