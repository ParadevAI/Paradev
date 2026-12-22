import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db } from "@superset/db/client";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import {
	recordBootEnd,
	recordBoxStopped,
	recordStopSeen,
} from "./sandbox-sleep";

const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
stub(db, { update: local.update.bind(local) });

const WS = "c0000000-0000-4000-8000-000000000001";
const scope = { cloudWorkspaceId: WS, organizationId: "org" };

async function reasonsAfter(
	boots: string,
	sessionId: string | null,
	record = () =>
		recordBootEnd(scope, { sessionId, reason: "user" }, { sent: true }),
): Promise<Record<string, string | null>> {
	await pg.exec(`
		DROP TABLE IF EXISTS cloud_workspace_boots, cloud_workspaces;
		CREATE TABLE cloud_workspaces (id text, organization_id text, status text, provider_sandbox_id text, sandbox_expires_at timestamptz, sandbox_session_id text, failure_reason text, failed_at timestamptz, updated_at timestamptz);
		CREATE TABLE cloud_workspace_boots (id text, cloud_workspace_id text, vercel_session_id text, started_at timestamptz DEFAULT now(), stopped_at timestamptz, end_reason text, updated_at timestamptz);
		INSERT INTO cloud_workspace_boots (id, cloud_workspace_id, vercel_session_id, stopped_at, end_reason) VALUES ${boots};
	`);
	await record();
	const { rows } = await pg.query<{ id: string; end_reason: string | null }>(
		"SELECT id, end_reason FROM cloud_workspace_boots",
	);
	return Object.fromEntries(rows.map((row) => [row.id, row.end_reason]));
}

test("a reason that comes after a wake's settle closed the boot as unknown replaces it, and the wake's own boot stays open", async () => {
	expect(
		await reasonsAfter(
			`('stopped', '${WS}', 'sess_1', now(), 'unknown'), ('waking', '${WS}', NULL, NULL, NULL)`,
			"sess_1",
		),
	).toEqual({ stopped: "user", waking: null });
});

test("the first reason wins, a boot with no session yet takes one only when no boot has the session, and another workspace's boots are left alone", async () => {
	expect(
		await reasonsAfter(
			`('stopped', '${WS}', 'sess_1', now(), 'idle'), ('waking', '${WS}', NULL, NULL, NULL)`,
			"sess_1",
		),
	).toEqual({ stopped: "idle", waking: null });
	expect(
		await reasonsAfter(
			`('unattached', '${WS}', NULL, NULL, NULL), ('other', 'c0000000-0000-4000-8000-000000000002', NULL, NULL, NULL)`,
			"sess_1",
		),
	).toEqual({ unattached: "user", other: null });
	expect(
		await reasonsAfter(
			`('open', '${WS}', 'sess_1', NULL, NULL), ('closed', '${WS}', 'sess_0', now(), 'unknown')`,
			null,
		),
	).toEqual({ open: "user", closed: "unknown" });
});

test("a caller that found the box stopped does not name the reason of a boot the meter closed as unknown", async () => {
	expect(
		await reasonsAfter(
			`('stopped', '${WS}', 'sess_1', now(), 'unknown')`,
			"sess_1",
			() =>
				recordStopSeen(
					{
						id: WS,
						organizationId: "org",
						providerSandboxId: "ws-box",
						sandboxExpiresAt: new Date(0),
					},
					{ sessionId: "sess_1" },
				),
		),
	).toEqual({ stopped: "unknown" });
});

test("a stop that a wake overtook ends the boot it stopped, not the wake's new one, and leaves the row on the new box awake", async () => {
	const ends = await reasonsAfter(
		`('stopped', '${WS}', 'sess_1', now(), 'unknown'), ('waking', '${WS}', NULL, NULL, NULL)`,
		"sess_1",
		async () => {
			await pg.exec(
				`INSERT INTO cloud_workspaces (id, organization_id, status, provider_sandbox_id, sandbox_session_id) VALUES ('${WS}', 'org', 'awake', 'ws-new', 'sess_1')`,
			);
			await recordBoxStopped(
				scope,
				{ sessionId: "sess_1", reason: "idle", box: "ws-old" },
				{ sent: true },
			);
		},
	);
	const { rows } = await pg.query<{ status: string }>(
		"SELECT status FROM cloud_workspaces",
	);
	expect({ ends, status: rows[0]?.status }).toEqual({
		ends: { stopped: "idle", waking: null },
		status: "awake",
	});
});
