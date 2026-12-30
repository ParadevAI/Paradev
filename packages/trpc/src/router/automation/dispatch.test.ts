import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import {
	createWorkspaceOnHost,
	type DispatchableAutomation,
	dispatchAutomation,
} from "./dispatch";

const AUTOMATION = {
	id: "00000000-0000-4000-8000-000000000001",
	name: "Email triage",
	organizationId: "00000000-0000-4000-8000-000000000002",
	ownerUserId: "00000000-0000-4000-8000-000000000003",
	agent: "claude",
	model: "sonnet",
	prompt: "Triage the email.",
	targetHostId: CLOUD_HOST_ID,
} as DispatchableAutomation;

test("a Relay access failure cannot redirect a PR automation to a fresh branch", async () => {
	let response: Response;
	const targets: (number | "branch")[] = [];
	const relay = Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		async fetch(req) {
			const { json } = (await req.json()) as { json: { pr?: number } };
			targets.push(json.pr ?? "branch");
			if (json.pr) return response;
			return Response.json({
				result: { data: { json: { workspace: { id: "fresh" } } } },
			});
		},
	});
	const create = () =>
		createWorkspaceOnHost({
			relayUrl: relay.url.origin,
			hostId: "host",
			jwt: "test",
			projectId: "project",
			automation: { ...AUTOMATION, tags: [] },
			runId: "run",
			pullRequest: 42,
		});
	try {
		response = new Response(null, { status: 503 });
		await expect(create()).rejects.toMatchObject({ status: 503 });
		const refusal = (status: number, message: string, path?: string) =>
			Response.json(
				{ error: { json: { message, data: { path } } } },
				{ status },
			);
		response = refusal(401, "Unauthorized");
		await expect(create()).rejects.toMatchObject({ status: 401 });
		response = refusal(400, "PR checkout failed", "workspaces.create");
		expect(await create()).toEqual({ workspaceId: "fresh" });
		expect(targets).toEqual([42, 42, 42, "branch"]);
	} finally {
		relay.stop(true);
	}
});

let banned = false;
stub(db.query.accountBanEvents, {
	findFirst: async () => (banned ? { banned: true } : undefined),
});
describe("a retry of a run whose cloud workspace was not ready", () => {
	let reclaimed: { set: unknown; where: { sql: string; params: unknown[] } };
	let inserts = 0;
	stub(db, {
		update: () => ({
			set: (set: unknown) => ({
				where: (where: SQL) => ({
					returning: async () => {
						reclaimed = { set, where: new PgDialect().sqlToQuery(where) };
						return [];
					},
				}),
			}),
		}),
		insert: () => {
			inserts += 1;
			throw new Error("a retry inserts no run");
		},
	});

	test("a banned owner cannot dispatch to a cloud or local host", async () => {
		banned = true;
		try {
			for (const targetHostId of [CLOUD_HOST_ID, "local"]) {
				const outcome = await dispatchAutomation({
					automation: { ...AUTOMATION, targetHostId },
					relayUrl: "https://relay.test",
					retry: true,
					trigger: { triggerId: "t", eventId: "e" },
				});
				expect(outcome).toMatchObject({
					status: "dispatch_failed",
					error: "Automation owner cannot start a run",
				});
				expect(reclaimed.set).toMatchObject({
					status: "dispatch_failed",
					hostId: targetHostId,
				});
			}
		} finally {
			banned = false;
		}
	});
	test("takes back only that cause's run that failed with cloud_not_ready, and inserts none", async () => {
		const outcome = await dispatchAutomation({
			automation: AUTOMATION,
			relayUrl: "https://relay.test",
			retry: true,
			trigger: { triggerId: "trigger_1", eventId: "event_1" },
		});

		expect(outcome).toEqual({ status: "conflict" });
		expect(inserts).toBe(0);
		expect(reclaimed.set).toEqual({
			status: "dispatching",
			model: "sonnet",
			hostId: CLOUD_HOST_ID,
			error: null,
			errorCode: null,
		});
		expect(reclaimed.where.sql).toBe(
			'("automation_runs"."automation_id" = $1 and ("automation_runs"."trigger_id" = $2 and "automation_runs"."event_id" = $3) and "automation_runs"."status" = $4 and "automation_runs"."error_code" = $5 and "automation_runs"."error" like $6)',
		);
		expect(reclaimed.where.params).toEqual([
			AUTOMATION.id,
			"trigger_1",
			"event_1",
			"dispatch_failed",
			"cloud_not_ready",
			"dispatch, no agent sent:%",
		]);
	});

	test("that now fails before it starts writes the new reason on that run instead of inserting one", async () => {
		const outcome = await dispatchAutomation({
			automation: { ...AUTOMATION, prompt: " " },
			relayUrl: "https://relay.test",
			retry: true,
			trigger: { triggerId: "trigger_1", eventId: "event_1" },
		});

		expect(outcome).toMatchObject({
			status: "dispatch_failed",
			errorCode: "no_instructions",
		});
		expect(inserts).toBe(0);
		expect(reclaimed.set).toEqual({
			model: "sonnet",
			hostId: CLOUD_HOST_ID,
			status: "dispatch_failed",
			error: "automation has no instructions",
			errorCode: "no_instructions",
		});
		expect(reclaimed.where.params).toEqual([
			AUTOMATION.id,
			"trigger_1",
			"event_1",
			"dispatch_failed",
			"cloud_not_ready",
			"dispatch, no agent sent:%",
		]);
	});
});
