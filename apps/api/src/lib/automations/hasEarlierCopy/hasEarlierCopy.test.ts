import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { hasEarlierCopy } from "./hasEarlierCopy";

const pg = new PGlite();
const database = drizzle({ client: pg });
const ORG = "00000000-0000-4000-8000-000000000001";
const OTHER_ORG = "00000000-0000-4000-8000-000000000002";
const id = (n: number) =>
	`00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;

test("only the first copy of a provider event in an organization has no earlier copy", async () => {
	await pg.exec(`
		CREATE TABLE automation_events (
			id uuid PRIMARY KEY,
			organization_id uuid NOT NULL,
			integration_connection_id uuid,
			provider text NOT NULL,
			external_event_id text NOT NULL,
			received_at timestamptz NOT NULL,
			dispatch_input jsonb
		);
		INSERT INTO automation_events VALUES
			('${id(1)}', '${OTHER_ORG}', '${id(91)}', 'slack', 'Ev1', '2026-12-12T10:31:29Z', '{}'),
			('${id(2)}', '${ORG}', '${id(92)}', 'slack', 'Ev1', '2026-12-12T10:31:30Z', '{}'),
			('${id(3)}', '${ORG}', '${id(93)}', 'slack', 'Ev1', '2026-12-12T10:31:31Z', '{}'),
			('${id(4)}', '${ORG}', '${id(94)}', 'slack', 'Ev1', '2026-12-12T10:31:31Z', '{}'),
			('${id(5)}', '${ORG}', '${id(92)}', 'slack', 'Ev2', '2026-12-12T10:31:32Z', '{}'),
			('${id(6)}', '${ORG}', '${id(92)}', 'linear', 'Ev3', '2026-12-12T10:31:29Z', NULL),
			('${id(7)}', '${ORG}', '${id(93)}', 'linear', 'Ev3', '2026-12-12T10:31:30Z', '{}');
	`);
	const earlier = async (n: number) => hasEarlierCopy(database as never, id(n));
	expect(await earlier(1)).toBe(false);
	expect(await earlier(2)).toBe(false);
	expect(await earlier(3)).toBe(true);
	expect(await earlier(4)).toBe(true);
	expect(await earlier(5)).toBe(false);
	expect(await earlier(7)).toBe(false);
});
