import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { automationEvents } from "@superset/db/schema";
import { getTableConfig } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { hasEarlierCopy } from "./hasEarlierCopy";

const pg = new PGlite();
const database = drizzle({ client: pg });
const ORG = "00000000-0000-4000-8000-000000000001";
const OTHER_ORG = "00000000-0000-4000-8000-000000000002";
const id = (n: number) =>
	`00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;
const earlier = (n: number) => hasEarlierCopy(database as never, id(n));

const columns = getTableConfig(automationEvents)
	.columns.map((column) => `${column.name} ${column.getSQLType()}`)
	.join(", ");
await pg.exec(`CREATE TABLE automation_events (${columns});`);

const copy = (
	n: number,
	org: string,
	provider: string,
	eventId: string,
	at: string,
	dispatchInput: string | null,
) =>
	`('${id(n)}', '${org}', '${id(90 + (n % 10))}', '${provider}', '${eventId}', '2026-12-12T10:31:${at}Z', ${dispatchInput === null ? "NULL" : `'${dispatchInput}'`})`;
const insert = (rows: string[]) =>
	pg.exec(`
		INSERT INTO automation_events (id, organization_id, integration_connection_id, provider, external_event_id, received_at, dispatch_input)
		VALUES ${rows.join(",\n")};
	`);

test("only the first copy of a provider event in an organization has no earlier copy", async () => {
	await insert([
		copy(1, OTHER_ORG, "slack", "Ev1", "29", "{}"),
		copy(2, ORG, "slack", "Ev1", "30", "{}"),
		copy(3, ORG, "slack", "Ev1", "31", "{}"),
		copy(4, ORG, "slack", "Ev1", "31", "{}"),
		copy(5, ORG, "slack", "Ev2", "32", "{}"),
		copy(6, ORG, "linear", "Ev3", "29", null),
		copy(7, ORG, "linear", "Ev3", "30", "{}"),
	]);
	expect(await earlier(1)).toBe(false);
	expect(await earlier(2)).toBe(false);
	expect(await earlier(3)).toBe(true);
	expect(await earlier(4)).toBe(true);
	expect(await earlier(5)).toBe(false);
	expect(await earlier(7)).toBe(false);
});

test("a Linear copy scoped to another owner's automations is not an earlier copy", async () => {
	const owner = (user: string) =>
		JSON.stringify({ event: {}, ownerUserId: user });
	await insert([
		copy(11, ORG, "linear", "D", "40", owner("alice")),
		copy(12, ORG, "linear", "D", "41", owner("bob")),
		copy(13, ORG, "linear", "D", "42", owner("alice")),
	]);
	expect(await earlier(11)).toBe(false);
	expect(await earlier(12)).toBe(false);
	expect(await earlier(13)).toBe(true);
});
