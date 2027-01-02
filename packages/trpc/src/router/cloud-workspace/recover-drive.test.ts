import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db } from "@superset/db/client";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import * as recovery from "../../lib/sandbox/recover-drive";
import * as vercel from "../../lib/sandbox/vercel";
import { recoverWorkspaceDrive } from "./recover-drive";

const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
const id = "0b8f4c1e-2a3d-4e5f-8a9b-1c2d3e4f5a6b";
let duringCopy: string;
stub(db, {
	select: local.select.bind(local),
	update: local.update.bind(local),
});
stub(vercel, { sandboxExists: async () => false });
stub(recovery, {
	recoverDrive: async (
		_id: string,
		_drive: string,
		install?: (target: string, backup: string) => Promise<void>,
	) => {
		if (duringCopy) await pg.exec(duringCopy);
		await install?.("replacement", "backup");
	},
});
afterAll(() => pg.close());
beforeAll(async () => {
	await pg.exec(`
		create table cloud_workspaces(id uuid,provider text,status text,deleted_at timestamptz,provider_sandbox_id text,drive_name text,sandbox_url text,updated_at timestamptz);
		create table cloud_workspace_boots(cloud_workspace_id uuid,stopped_at timestamptz, finalized_through timestamptz, lock_open boolean);
	`);
});
beforeEach(async () => {
	duringCopy = "";
	await pg.exec(`truncate cloud_workspaces, cloud_workspace_boots;
	insert into cloud_workspaces values ('${id}','vercel','asleep',null,'box','original','stale',now())`);
});
async function read() {
	return (
		await pg.query(
			"select drive_name,provider_sandbox_id,sandbox_url from cloud_workspaces",
		)
	).rows[0];
}
test("installs the verified drive under a fresh box name to invalidate stale wakes", async () => {
	await recoverWorkspaceDrive(id, "original", true);
	expect(await read()).toEqual({
		drive_name: "replacement",
		provider_sandbox_id: expect.stringMatching(/^ws-0b8f4c1e/),
		sandbox_url: null,
	});
});
test("a wake reusing the same name invalidates the copy", async () => {
	duringCopy = "update cloud_workspaces set provider_sandbox_id='box'";
	await expect(recoverWorkspaceDrive(id, "original", true)).rejects.toThrow(
		"changed",
	);
	expect(await read()).toMatchObject({ drive_name: "original" });
});
test.each([
	["an active boot", "null,null,true"],
	["unsettled usage", "now(),null,false"],
	["a held lock", "now(),now(),true"],
])("%s prevents a recovery switch", async (_, values) => {
	duringCopy = `insert into cloud_workspace_boots values ('${id}',${values})`;
	await expect(recoverWorkspaceDrive(id, "original", true)).rejects.toThrow(
		"changed",
	);
	expect(await read()).toMatchObject({ drive_name: "original" });
});
