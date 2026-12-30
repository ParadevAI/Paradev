import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { automationEvents } from "@superset/db/schema";
import { getTableConfig } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { candidatesToRun } from "./candidatesToRun";

const pg = new PGlite();
const database = drizzle({ client: pg });
const ids = () => crypto.randomUUID();
const [ORG, ALICE, BOB, ALICES_DEV, GROUPS_DEV, GROUP] = [
	ids(),
	ids(),
	ids(),
	ids(),
	ids(),
	ids(),
];
const slack = { alice: ids(), bob: ids(), organization: ids() };
const automation = {
	alicesDev: ids(),
	groupsDevForBob: ids(),
	alicesOwn: ids(),
};
const copies = { bob: ids(), alice: ids(), organization: ids() };

const eventColumns = getTableConfig(automationEvents)
	.columns.map((column) => `${column.name} ${column.getSQLType()}`)
	.join(", ");
await pg.exec(`
	CREATE SCHEMA chats;
	CREATE TABLE chats.agents (id uuid, owner_user_id uuid);
	CREATE TABLE chats.group_members (group_id uuid, user_id uuid);
	CREATE TABLE automations (id uuid, dev_agent_id uuid, dev_group_id uuid, owner_user_id uuid);
	CREATE TABLE connections (id uuid, owner_kind text, connected_by_user_id uuid);
	CREATE TABLE automation_events (${eventColumns});
	INSERT INTO chats.agents VALUES ('${ALICES_DEV}', '${ALICE}'), ('${GROUPS_DEV}', NULL);
	INSERT INTO automations VALUES
		('${automation.alicesDev}', '${ALICES_DEV}', '${GROUP}', '${ALICE}'),
		('${automation.groupsDevForBob}', '${GROUPS_DEV}', '${GROUP}', '${BOB}'),
		('${automation.alicesOwn}', NULL, NULL, '${ALICE}');
	INSERT INTO chats.group_members VALUES ('${GROUP}', '${ALICE}'), ('${GROUP}', '${BOB}');
	INSERT INTO connections VALUES
		('${slack.alice}', 'user', '${ALICE}'),
		('${slack.bob}', 'user', '${BOB}'),
		('${slack.organization}', 'org', '${BOB}');
	INSERT INTO automation_events (id, organization_id, integration_connection_id, provider, external_event_id, received_at, dispatch_input) VALUES
		('${copies.bob}', '${ORG}', '${slack.bob}', 'slack', 'Ev1', '2026-12-12T10:31:01Z', '{}'),
		('${copies.alice}', '${ORG}', '${slack.alice}', 'slack', 'Ev1', '2026-12-12T10:31:02Z', '{}'),
		('${copies.organization}', '${ORG}', '${slack.organization}', 'sentry', 'Ev2', '2026-12-12T10:31:03Z', '{}');
`);

const all = Object.values(automation).map((automationId) => ({
	automationId,
	connectionId: null as string | null,
}));
const runs = async (
	from: keyof typeof copies,
	connectionId: string,
	candidates: Parameters<typeof candidatesToRun>[1] = all,
) =>
	(
		await candidatesToRun(database as never, candidates, {
			eventId: copies[from],
			connectionId,
		})
	).map((candidate) => candidate.automationId);

test("a Dev's trigger runs only on the copy that came to its person's account, others on the first copy", async () => {
	expect(await runs("bob", slack.bob)).toEqual([
		automation.groupsDevForBob,
		automation.alicesOwn,
	]);
	expect(await runs("alice", slack.alice)).toEqual([automation.alicesDev]);
});

test("a Dev's trigger pinned to another person's account does not run", async () => {
	expect(
		await runs("bob", slack.bob, [
			{ automationId: automation.alicesDev, connectionId: slack.bob },
			{ automationId: automation.alicesOwn, connectionId: slack.bob },
		]),
	).toEqual([automation.alicesOwn]);
});

test("a group's Dev listens on an account a member lends it, on that member's copy only", async () => {
	const lent = (ownerUserId: string | null) => [
		{
			automationId: automation.groupsDevForBob,
			connectionId: slack.alice,
			ownerUserId,
		},
	];
	expect(await runs("alice", slack.alice, lent(ALICE))).toEqual([
		automation.groupsDevForBob,
	]);
	expect(await runs("alice", slack.alice, lent(null))).toEqual([]);
	expect(await runs("alice", slack.alice, lent(BOB))).toEqual([]);
});

test("an organization's account is for every Dev in it", async () => {
	expect(await runs("organization", slack.organization)).toEqual(
		Object.values(automation),
	);
});

test("a group's Dev stops listening on the account of a person who left the group", async () => {
	await pg.query("DELETE FROM chats.group_members WHERE user_id = $1", [BOB]);
	expect(await runs("bob", slack.bob)).toEqual([automation.alicesOwn]);
});
