import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import { type DispatchableAutomation, dispatchAutomation } from "./dispatch";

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
