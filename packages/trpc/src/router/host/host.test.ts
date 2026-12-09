import { describe, expect, mock, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db } from "@superset/db/client";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import {
	createCallerFactory,
	createTRPCContext,
	createTRPCRouter,
} from "../../trpc";
import { hostRouter } from "./host";
import { presenceDeps } from "./presence";

const ORG = "00000000-0000-4000-8000-00000000000a";
const OTHER_ORG = "00000000-0000-4000-8000-00000000000b";
const USER = "00000000-0000-4000-8000-000000000001";
const OTHER_USER = "00000000-0000-4000-8000-000000000002";

const pg = new PGlite();
await pg.exec(`
	CREATE TABLE v2_hosts (organization_id uuid, machine_id text, name text, wake_command text, version text, platform text, install_source text, allow_cloud_workspaces boolean);
	CREATE TABLE v2_users_hosts (organization_id uuid, user_id uuid, host_id text, role text);
	INSERT INTO v2_hosts VALUES
		('${ORG}', 'own', 'own', NULL, NULL, NULL, NULL, false),
		('${ORG}', 'shared', 'shared', NULL, NULL, NULL, NULL, false),
		('${ORG}', 'theirs', 'theirs', NULL, NULL, NULL, NULL, false),
		('${OTHER_ORG}', 'own', 'elsewhere', NULL, NULL, NULL, NULL, false);
	INSERT INTO v2_users_hosts VALUES
		('${ORG}', '${USER}', 'own', 'owner'),
		('${ORG}', '${USER}', 'shared', 'member'),
		('${ORG}', '${OTHER_USER}', 'theirs', 'owner'),
		('${OTHER_ORG}', '${USER}', 'own', 'owner');
`);
const local = drizzle({ client: pg, casing: "snake_case" });

const asked: string[][] = [];
stub(db, { select: local.select.bind(local) });
stub(db.query.members, { findFirst: async () => undefined });
stub(presenceDeps, {
	mint: async () => "server-token",
	fetchPresence: mock(async (_token: string, hostIds: string[]) => {
		asked.push(hostIds);
		return Object.fromEntries(
			hostIds.map((id) => [id, { online: true, lastSeenAt: null }]),
		);
	}),
	cache: new Map(),
});

const caller = createCallerFactory(createTRPCRouter({ host: hostRouter }))(
	createTRPCContext({
		session: {
			user: { id: USER, email: "user@example.com" },
			session: { activeOrganizationId: ORG },
		} as never,
		auth: {} as never,
		headers: new Headers(),
	}),
);

describe("host.list", () => {
	test("asks the relay only about hosts the caller has in this organization", async () => {
		asked.length = 0;
		const hosts = await caller.host.list({ organizationId: ORG });

		expect(asked.flat().sort()).toEqual([`${ORG}:own`, `${ORG}:shared`]);
		expect(hosts.map((host) => host.id).sort()).toEqual(["own", "shared"]);
	});

	test("asks nothing for an organization the caller is not in", async () => {
		asked.length = 0;
		await expect(
			caller.host.list({ organizationId: OTHER_ORG }),
		).rejects.toThrow("Not a member of this organization");
		expect(asked).toEqual([]);
	});
});
