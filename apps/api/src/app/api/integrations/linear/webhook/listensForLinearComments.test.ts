import { beforeEach, expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import {
	agentRoutines,
	agents,
	automations,
	automationTriggers,
} from "@superset/db/schema";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { listensForLinearComments } from "./listensForLinearComments";

const pg = new PGlite();
const database = drizzle({ client: pg });

for (const table of [automations, automationTriggers, agents, agentRoutines]) {
	const config = getTableConfig(table as PgTable);
	const columns = config.columns
		.map(
			(column) =>
				`${column.name} ${column.columnType === "PgEnumColumn" ? "text" : column.getSQLType()}`,
		)
		.join(", ");
	await pg.exec(`CREATE TABLE ${config.name} (${columns});`);
}

const ORG = "00000000-0000-4000-8000-000000000001";
const OWNER = "00000000-0000-4000-8000-000000000002";
const OTHER_USER = "00000000-0000-4000-8000-000000000003";
const CONNECTION = "00000000-0000-4000-8000-000000000004";
const OTHER_CONNECTION = "00000000-0000-4000-8000-000000000005";
const AUTOMATION = "00000000-0000-4000-8000-000000000010";
const AGENT = "00000000-0000-4000-8000-000000000020";
const connection = {
	id: CONNECTION,
	organizationId: ORG,
	connectedByUserId: OWNER,
};
const listens = () => listensForLinearComments(database as never, connection);

beforeEach(async () => {
	await pg.exec(
		"DELETE FROM automation_triggers; DELETE FROM automations; DELETE FROM agent_routines; DELETE FROM agents;",
	);
});

async function automation(params: {
	event: string;
	owner?: string;
	enabled?: boolean;
	connectionId?: string | null;
}) {
	await pg.query(
		"INSERT INTO automations (id, organization_id, owner_user_id, enabled) VALUES ($1, $2, $3, $4)",
		[AUTOMATION, ORG, params.owner ?? OWNER, params.enabled ?? true],
	);
	await pg.query(
		"INSERT INTO automation_triggers (id, organization_id, automation_id, kind, config, connection_id) VALUES (gen_random_uuid(), $1, $2, 'linear', $3, $4)",
		[
			ORG,
			AUTOMATION,
			JSON.stringify({ kind: "linear", event: params.event }),
			params.connectionId ?? null,
		],
	);
}

async function routine(params: {
	events: string[];
	paused?: boolean;
	creator?: string;
}) {
	await pg.query(
		"INSERT INTO agents (id, organization_id, paused_at) VALUES ($1, $2, $3)",
		[AGENT, ORG, params.paused ? new Date() : null],
	);
	await pg.query(
		"INSERT INTO agent_routines (id, organization_id, agent_id, created_by_user_id, enabled, triggers) VALUES (gen_random_uuid(), $1, $2, $3, true, $4)",
		[
			ORG,
			AGENT,
			params.creator ?? OWNER,
			JSON.stringify(
				params.events.map((event) => ({
					connectionId: null,
					config: { kind: "linear", event },
				})),
			),
		],
	);
}

test("an owner's enabled comment trigger on this or any connection listens", async () => {
	await automation({ event: "comment.updated" });
	expect(await listens()).toBe(true);
	await pg.exec("DELETE FROM automation_triggers; DELETE FROM automations;");
	await automation({ event: "comment.created", connectionId: CONNECTION });
	expect(await listens()).toBe(true);
});

test.each([
	["an issue trigger", { event: "issue.created" }],
	["a paused automation", { event: "comment.created", enabled: false }],
	[
		"another member's automation",
		{ event: "comment.created", owner: OTHER_USER },
	],
	[
		"a trigger pinned to another connection",
		{ event: "comment.created", connectionId: OTHER_CONNECTION },
	],
] as const)("%s does not listen", async (_name, params) => {
	await automation(params);
	expect(await listens()).toBe(false);
});

test("a routine listens through any of its triggers, unless its Dev is paused", async () => {
	await routine({ events: ["issue.created", "comment.created"] });
	expect(await listens()).toBe(true);
	await pg.exec("DELETE FROM agent_routines; DELETE FROM agents;");
	await routine({ events: ["comment.created"], paused: true });
	expect(await listens()).toBe(false);
	await pg.exec("DELETE FROM agent_routines; DELETE FROM agents;");
	await routine({ events: ["comment.created"], creator: OTHER_USER });
	expect(await listens()).toBe(false);
});
