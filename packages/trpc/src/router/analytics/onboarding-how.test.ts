import { beforeEach, describe, expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db } from "@superset/db/client";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import {
	hasCloudWorkspace,
	hasRecordedStep,
	howMet,
	metRequirement,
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
		CREATE TABLE cloud_workspaces (id text, organization_id text, created_by_user_id text);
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
		expect(
			await metRequirement(
				"user-1",
				"org-1",
				"agent",
				async () => new Date("2026-11-20T00:00:00Z"),
			),
		).toEqual({ how: "self", completedAt: new Date("2026-11-20T00:00:00Z") });

		await pg.exec(
			`INSERT INTO agent_credentials VALUES ('user-1', '2026-11-12');`,
		);
		expect(
			await metRequirement(
				"user-1",
				"org-1",
				"agent",
				async () => new Date("2026-11-20T00:00:00Z"),
			),
		).toEqual({ how: "self", completedAt: new Date("2026-11-12T00:00:00Z") });
	});

	test("ignores suspended installations and archived environments", async () => {
		await pg.exec(`
			INSERT INTO github_installations VALUES ('org-1', 'user-1', true, '2026-11-20');
			INSERT INTO environments VALUES ('org-1', 'user-1', 'organization', '2026-11-21', '2026-11-20');
		`);

		expect(await metRequirement("user-1", "org-1", "github")).toBeNull();
		expect(await metRequirement("user-1", "org-1", "environment")).toBeNull();
	});

	test("is null for someone outside the organization", async () => {
		expect(await proRequirements("user-1", "org-2")).toBeNull();
	});
});

describe("hasCloudWorkspace", () => {
	test("only counts the person's own workspaces in that organization", async () => {
		await pg.exec(`
			INSERT INTO cloud_workspaces VALUES ('ws-1', 'org-1', 'user-2'), ('ws-2', 'org-2', 'user-1');
		`);
		expect(await hasCloudWorkspace("user-1", "org-1")).toBe(false);

		await pg.exec(
			`INSERT INTO cloud_workspaces VALUES ('ws-3', 'org-1', 'user-1');`,
		);
		expect(await hasCloudWorkspace("user-1", "org-1")).toBe(true);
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

describe("hasRecordedStep", () => {
	test("only finds the step of that person and organization", async () => {
		await recordRequirementMet("user-1", "org-2", "eligible", JOINED);
		await recordRequirementMet("user-2", "org-1", "eligible", JOINED);
		expect(await hasRecordedStep("user-1", "org-1", "eligible")).toBe(false);

		await recordRequirementMet("user-1", "org-1", "eligible", JOINED);
		expect(await hasRecordedStep("user-1", "org-1", "eligible")).toBe(true);
		expect(await hasRecordedStep("user-1", "org-1", "github")).toBe(false);
	});
});
