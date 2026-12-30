import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { cloudWorkspaces } from "@superset/db/schema";
import { drizzle } from "drizzle-orm/pglite";
import { DAY_MS, WAIT } from "./wait";

test("asleep: idle counts from the last stop only for a session a stopped boot recorded", async () => {
	const pg = new PGlite();
	const local = drizzle({ client: pg, casing: "snake_case" });
	const ago = (days: number) =>
		new Date(Date.now() - days * DAY_MS).toISOString();
	await pg.exec(`
		CREATE TABLE cloud_workspaces (id text, deleted_at timestamptz, created_at timestamptz, sandbox_expires_at timestamptz, sandbox_session_id text);
		CREATE TABLE cloud_workspace_boots (cloud_workspace_id text, started_at timestamptz, stopped_at timestamptz, vercel_session_id text);
		INSERT INTO cloud_workspaces VALUES
			('no-boots', NULL, '${ago(60)}', '${ago(28)}', 'sess-a'),
			('booted', NULL, '${ago(60)}', '${ago(25)}', 'sess-b'),
			('later-unbilled', NULL, '${ago(60)}', '${ago(25)}', 'sess-d');
		INSERT INTO cloud_workspace_boots VALUES
			('booted', '${ago(41)}', '${ago(40)}', 'sess-b'),
			('later-unbilled', '${ago(41)}', '${ago(40)}', 'sess-c');
	`);
	const due = await local
		.select({ id: cloudWorkspaces.id })
		.from(cloudWorkspaces)
		.where(WAIT.asleep.since(new Date(Date.now() - WAIT.asleep.ms)));
	expect(due.map((row) => row.id)).toEqual(["booted"]);
});
