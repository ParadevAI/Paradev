import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { mergeProjectReferences } from "./mergeProjectReferences";

const org = "00000000-0000-4000-8000-000000000001";
const user = "00000000-0000-4000-8000-000000000002";
const source = "00000000-0000-4000-8000-000000000003";
const target = "00000000-0000-4000-8000-000000000004";
const environment = "00000000-0000-4000-8000-000000000005";

test("moves owned references atomically and refuses another user's automation", async () => {
	const client = new PGlite();
	try {
		await client.exec(`
			CREATE TABLE automations (organization_id uuid, owner_user_id uuid, v2_project_id uuid, updated_at timestamptz);
			CREATE TABLE environments (id uuid PRIMARY KEY, organization_id uuid, scope text, created_by_user_id uuid);
			CREATE TABLE environment_projects (id uuid DEFAULT gen_random_uuid(), organization_id uuid, environment_id uuid, project_id text, created_at timestamptz DEFAULT now(), UNIQUE(environment_id, project_id));
			CREATE TABLE v2_workspaces (organization_id uuid, project_id uuid, host_id text, type text, created_by_user_id uuid, updated_at timestamptz);
		`);
		await client.query(
			"INSERT INTO environments VALUES ($1,$2,'personal',$3)",
			[environment, org, user],
		);
		await client.query(
			"INSERT INTO environment_projects (organization_id,environment_id,project_id) VALUES ($1,$2,$3),($1,$2,$4)",
			[org, environment, source, target],
		);
		await client.query("INSERT INTO automations VALUES ($1,$2,$3,now())", [
			org,
			user,
			source,
		]);
		await client.query(
			"INSERT INTO v2_workspaces VALUES ($1,$2,'host-a','worktree',$3,now())",
			[org, source, user],
		);
		const db = drizzle(client, { casing: "snake_case" });
		const run = (dryRun = false) =>
			db.transaction((tx) =>
				mergeProjectReferences(tx as never, {
					organizationId: org,
					userId: user,
					sourceId: source,
					targetId: target,
					dryRun,
					checkEnvironmentAccess: async () => {},
				}),
			);
		await run(true);
		expect(
			(await client.query("SELECT v2_project_id FROM automations")).rows,
		).toEqual([{ v2_project_id: source }]);
		await run();
		expect(
			(await client.query("SELECT project_id FROM environment_projects")).rows,
		).toEqual([{ project_id: target }]);
		expect(
			(await client.query("SELECT v2_project_id FROM automations")).rows,
		).toEqual([{ v2_project_id: target }]);
		expect(
			(await client.query("SELECT project_id FROM v2_workspaces")).rows,
		).toEqual([{ project_id: target }]);
		await client.query("INSERT INTO automations VALUES ($1,$2,$3,now())", [
			org,
			target,
			source,
		]);
		await expect(run()).rejects.toThrow("another user");
		expect(
			(
				await client.query(
					"SELECT v2_project_id FROM automations WHERE owner_user_id=$1",
					[target],
				)
			).rows,
		).toEqual([{ v2_project_id: source }]);
	} finally {
		await client.close();
	}
});
