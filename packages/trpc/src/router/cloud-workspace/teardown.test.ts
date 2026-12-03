import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { db } from "@superset/db/client";
import { cloudWorkspaces, environmentBuilds } from "@superset/db/schema";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as sandbox from "../../lib/sandbox";
import { anyOf, teardownBox } from "./teardown";

const vercelEnv = process.env.VERCEL_ENV;
beforeAll(() => {
	process.env.VERCEL_ENV = "production";
});
afterAll(() => {
	process.env.VERCEL_ENV = vercelEnv;
});

let calls: string[] = [];
let named: string[] = [];
/** Goldens environment_builds keeps, by whether their environment is archived. */
let kept: Array<{ name: string; environmentArchived: boolean }> = [];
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
		calls.push(`delete:${name}`);
	},
	waitForDriveDetached: async (name: string) => {
		calls.push(`detached:${name}`);
	},
	deleteDrive: async (name: string) => {
		calls.push(`delete:${name}`);
	},
});

beforeEach(() => {
	calls = [];
	named = [];
	kept = [];
});

describe("teardownBox", () => {
	test("stops, then deletes a box no row names", async () => {
		expect(await teardownBox("ws-old")).toBe(true);
		expect(calls).toEqual(["stop:ws-old", "delete:ws-old"]);
	});

	test("deletes a workspace's drive after its box, once the box has let go of it", async () => {
		expect(await teardownBox("ws-old", "drive-ws-old")).toBe(true);
		expect(calls).toEqual([
			"stop:ws-old",
			"delete:ws-old",
			"detached:drive-ws-old",
			"delete:drive-ws-old",
		]);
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
		expect(calls).toEqual(["stop:envb-kept", "delete:envb-kept"]);
	});

	test("outside production it stops and deletes nothing", async () => {
		process.env.VERCEL_ENV = "preview";
		try {
			expect(await teardownBox("ws-old")).toBe(false);
		} finally {
			process.env.VERCEL_ENV = "production";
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
