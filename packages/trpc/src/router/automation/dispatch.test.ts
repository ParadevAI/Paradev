import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as realtime from "../../lib/realtime";
import { WakeHeldError } from "../cloud-workspace/wake";
import * as cloudDispatch from "./cloudDispatch";
import { type DispatchableAutomation, dispatchAutomation } from "./dispatch";

const AUTOMATION = {
	id: "00000000-0000-4000-8000-000000000001",
	name: "Email triage",
	organizationId: "00000000-0000-4000-8000-000000000002",
	ownerUserId: "00000000-0000-4000-8000-000000000003",
	agent: "claude",
	prompt: "Triage the email.",
	targetHostId: CLOUD_HOST_ID,
} as DispatchableAutomation;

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

describe("a cloud run whose workspace's wakes are held", () => {
	let settled: unknown;
	stub(db, {
		insert: () => ({
			values: () => ({
				onConflictDoNothing: () => ({
					returning: async () => [{ id: "run_1" }],
				}),
			}),
		}),
		update: () => ({
			set: (set: unknown) => ({
				where: async () => {
					settled = set;
				},
			}),
		}),
	});
	stub(realtime, { nudge: () => {} });
	stub(cloudDispatch, {
		runInCloud: async () => {
			throw new WakeHeldError(new Date(Date.now() + 60_000));
		},
	});

	test("is recorded as missed, not failed, and is not retried", async () => {
		const outcome = await dispatchAutomation({
			automation: AUTOMATION,
			relayUrl: "https://relay.test",
			scheduledFor: new Date(),
		});

		expect(outcome).toMatchObject({
			status: "skipped_offline",
			runId: "run_1",
		});
		expect(outcome).not.toHaveProperty("retryable");
		expect(settled).toMatchObject({ status: "skipped_offline" });
	});
});
