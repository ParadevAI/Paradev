import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import type { MatchableEvent } from "@superset/shared/automation-matching";
import * as billing from "@superset/trpc/billing";
import { Client } from "@upstash/qstash";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import { dispatchMatchingTriggers } from "./dispatchMatchingTriggers";

const ORG = "00000000-0000-4000-8000-000000000001";
const CONNECTION = "00000000-0000-4000-8000-0000000000c2";
const EVENT = "00000000-0000-4000-8000-0000000000e2";

const message = {
	provider: "slack",
	eventType: "message",
	names: ["message_in_channel"],
	actorId: "U1",
	actorLogin: "U1",
	channelId: "C1",
	body: "a new email",
	reaction: null,
	isThreadReply: false,
} as MatchableEvent;

const trigger = (triggerId: string, connectionId: string | null) => ({
	triggerId,
	connectionId,
	automationId: `automation-${triggerId}`,
	ownerUserId: "user_1",
	config: {
		kind: "slack",
		event: "message_in_channel",
		channels: { mode: "list", ids: ["C1"] },
		emoji: { mode: "any" },
		actor: { mode: "any" },
		messageFilter: null,
	},
});

describe("a Slack message recorded once per connection of the workspace", () => {
	let candidates: ReturnType<typeof trigger>[] = [];
	let earlierCopy: Array<{ id: string }> = [];
	let copyLookups: Array<{ sql: string; params: unknown[] }> = [];
	let published: string[] = [];
	beforeEach(() => {
		copyLookups = [];
		published = [];
	});
	stub(billing, { organizationPlan: async () => "pro" });
	stub(Client.prototype, {
		batchJSON: async (messages: Array<{ body: { triggerId: string } }>) => {
			published.push(...messages.map((m) => m.body.triggerId));
			return [];
		},
	});
	stub(db, {
		select: (fields: Record<string, unknown>) => ({
			from: () => ({
				innerJoin: () => ({
					where: (where: SQL) => {
						if ("triggerId" in fields) return Promise.resolve(candidates);
						const { sql, params } = new PgDialect().sqlToQuery(where);
						copyLookups.push({ sql, params });
						return { limit: async () => earlierCopy };
					},
				}),
			}),
		}),
		update: () => ({ set: () => ({ where: async () => [] }) }),
	});
	const dispatch = () =>
		dispatchMatchingTriggers({
			organizationId: ORG,
			eventId: EVENT,
			event: message,
			integrationConnectionId: CONNECTION,
		});

	test("runs a trigger pinned to no account only from the first copy recorded", async () => {
		candidates = [trigger("unpinned", null), trigger("pinned", CONNECTION)];
		earlierCopy = [{ id: "the first copy" }];

		await dispatch();

		expect(published).toEqual(["pinned"]);
		expect(copyLookups).toEqual([
			{
				sql: '("self"."id" = $1 and "automation_events"."id" <> $2 and "automation_events"."received_at" >= "self"."received_at" - interval \'10 minutes\' and ("automation_events"."received_at", "automation_events"."id") < ("self"."received_at", "self"."id"))',
				params: [EVENT, EVENT],
			},
		]);
	});

	test("runs it from the first copy", async () => {
		earlierCopy = [];

		await dispatch();

		expect(published).toEqual(["unpinned", "pinned"]);
	});

	test("looks for an earlier copy only when a trigger is pinned to no account", async () => {
		candidates = [trigger("pinned", CONNECTION)];
		earlierCopy = [{ id: "the first copy" }];

		await dispatch();

		expect(published).toEqual(["pinned"]);
		expect(copyLookups).toEqual([]);
	});
});
