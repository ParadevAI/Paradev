import { beforeEach, describe, expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db } from "@superset/db/client";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import {
	firstCloudWorkspaceAt,
	howMet,
	proRequirements,
	recordRequirementMet,
} from "./onboarding-how";

const JOINED = new Date("2026-11-10T00:00:00Z");

const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
stub(db, {
	select: local.select.bind(local),
	insert: local.insert.bind(local),
});

beforeEach(async () => {
	await pg.exec(`
		DROP SCHEMA IF EXISTS auth CASCADE;
		DROP TABLE IF EXISTS github_installations, environments, agent_credentials, user_onboarding, cloud_workspaces;
		CREATE TABLE cloud_workspaces (id text, organization_id text, created_by_user_id text, created_at timestamptz);
		CREATE SCHEMA auth;
		CREATE TABLE auth.members (user_id text, organization_id text, created_at timestamptz);
		CREATE TABLE github_installations (organization_id text, connected_by_user_id text, suspended boolean, created_at timestamptz);
		CREATE TABLE environments (organization_id text, created_by_user_id text, scope text, archived_at timestamptz, created_at timestamptz);
		CREATE TABLE agent_credentials (user_id text, created_at timestamptz);
		CREATE TABLE user_onboarding (user_id text, organization_id text, flow text, step text, completed_at timestamptz, PRIMARY KEY (user_id, organization_id, flow, step));
		INSERT INTO auth.members VALUES ('user-1', 'org-1', '${JOINED.toISOString()}');
	`);
});

describe("howMet", () => {
	test("the person did it themselves", () => {
		expect(
			howMet({
				userId: "user-1",
				doneBy: "user-1",
				doneAt: new Date("2026-11-01T00:00:00Z"),
				joinedAt: JOINED,
			}),
		).toBe("self");
	});

	test("it was already done when they joined", () => {
		expect(
			howMet({
				userId: "user-1",
				doneBy: "user-2",
				doneAt: new Date("2026-11-01T00:00:00Z"),
				joinedAt: JOINED,
			}),
		).toBe("existing");
	});

	test("a teammate did it after they joined", () => {
		expect(
			howMet({
				userId: "user-1",
				doneBy: null,
				doneAt: new Date("2026-11-20T00:00:00Z"),
				joinedAt: JOINED,
			}),
		).toBe("teammate");
	});
});

describe("proRequirements", () => {
	test("derives each step from its source table", async () => {
		await pg.exec(`
			INSERT INTO github_installations VALUES ('org-1', 'user-2', false, '2026-11-01');
			INSERT INTO environments VALUES ('org-1', 'user-2', 'personal', NULL, '2026-11-01');
			INSERT INTO agent_credentials VALUES ('user-1', '2026-11-15');
		`);

		expect(await proRequirements("user-1", "org-1")).toEqual({
			github: { how: "existing", completedAt: JOINED },
			environment: null,
			agent: { how: "self", completedAt: new Date("2026-11-15T00:00:00Z") },
		});
	});

	test("counts an agent account in the router, the earlier of both stores", async () => {
		const routerAccountAt = async () => new Date("2026-11-20T00:00:00Z");
		expect(
			(await proRequirements("user-1", "org-1", routerAccountAt))?.agent,
		).toEqual({ how: "self", completedAt: new Date("2026-11-20T00:00:00Z") });

		await pg.exec(
			`INSERT INTO agent_credentials VALUES ('user-1', '2026-11-12');`,
		);
		expect(
			(await proRequirements("user-1", "org-1", routerAccountAt))?.agent,
		).toEqual({ how: "self", completedAt: new Date("2026-11-12T00:00:00Z") });
	});

	test("ignores suspended installations and archived environments", async () => {
		await pg.exec(`
			INSERT INTO github_installations VALUES ('org-1', 'user-1', true, '2026-11-20');
			INSERT INTO environments VALUES ('org-1', 'user-1', 'organization', '2026-11-21', '2026-11-20');
		`);

		expect(await proRequirements("user-1", "org-1")).toMatchObject({
			github: null,
			environment: null,
		});
	});

	test("is null for someone outside the organization", async () => {
		expect(await proRequirements("user-1", "org-2")).toBeNull();
	});
});

describe("firstCloudWorkspaceAt", () => {
	test("is the earliest of the person's own workspaces in that organization", async () => {
		await pg.exec(`
			INSERT INTO cloud_workspaces VALUES
				('ws-1', 'org-1', 'user-2', '2026-11-01'),
				('ws-2', 'org-2', 'user-1', '2026-11-01');
		`);
		expect(await firstCloudWorkspaceAt("user-1", "org-1")).toBeNull();

		await pg.exec(`
			INSERT INTO cloud_workspaces VALUES
				('ws-3', 'org-1', 'user-1', '2026-11-20'),
				('ws-4', 'org-1', 'user-1', '2026-11-12');
		`);
		expect(await firstCloudWorkspaceAt("user-1", "org-1")).toEqual(
			new Date("2026-11-12T00:00:00Z"),
		);
	});
});

describe("recordRequirementMet", () => {
	test("is true only the first time", async () => {
		expect(await recordRequirementMet("user-1", "org-1", "agent", JOINED)).toBe(
			true,
		);
		expect(await recordRequirementMet("user-1", "org-1", "agent", JOINED)).toBe(
			false,
		);
		expect(
			await recordRequirementMet("user-1", "org-1", "github", JOINED),
		).toBe(true);
	});
});
