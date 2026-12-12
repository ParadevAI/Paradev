import { beforeEach, describe, expect, mock, test } from "bun:test";
import { db } from "@superset/db/client";
import { slackTriggerConfigSchema } from "@superset/shared/automation-triggers";
import * as agentRoutines from "@superset/trpc/agent-routines";
import * as billing from "@superset/trpc/billing";
import * as connectors from "@superset/trpc/connectors";
import { Client } from "@upstash/qstash";
import * as recordEvent from "@/lib/automations/recordAutomationEvent";
import { stub } from "../../../../../../../test/stub";

const ORG = "org-1";
const TEAM = "T1";
const CHANNEL = "C1";

type Candidate = {
	triggerId: string;
	config: unknown;
	connectionId: string | null;
	automationId: string;
	ownerUserId: string;
};
let candidates: Candidate[] = [];

stub(connectors, {
	accountConnections: mock(async () => [
		{ id: "conn-1", organizationId: ORG, connectedByUserId: "user-1" },
	]),
});
stub(billing, { organizationPlan: mock(async () => "pro") });
stub(agentRoutines, { notifyRoutinesOfEvent: mock(async () => undefined) });

let eventSeq = 0;
const recorded: Array<{ resourceKey: string }> = [];
stub(recordEvent, {
	recordAutomationEvent: mock(
		async (_database: unknown, input: { resourceKey: string }) => {
			recorded.push(input);
			return { id: `event-${++eventSeq}` };
		},
	),
});

stub(db, {
	select: () => ({
		from: () => ({
			innerJoin: () => ({
				where: () =>
					Object.assign(Promise.resolve(candidates), { limit: async () => [] }),
			}),
		}),
	}),
	update: () => ({ set: () => ({ where: async () => undefined }) }),
});

const published: Array<{ body: { triggerId: string } }> = [];
stub(Client.prototype, {
	batchJSON: mock(async (messages: Array<{ body: { triggerId: string } }>) => {
		published.push(...messages);
		return [];
	}),
});

const { isAutomationEvent, processAutomationEvent } = await import(
	"./process-automation-event"
);

function messageTrigger(triggerId: string, includeThreadReplies?: boolean) {
	const { includeThreadReplies: parsed, ...rest } =
		slackTriggerConfigSchema.parse({
			kind: "slack",
			event: "message_in_channel",
			channels: { mode: "list", ids: [CHANNEL] },
			emoji: { mode: "any" },
			actor: { mode: "any" },
			includeThreadReplies,
		});
	return {
		triggerId,
		// A row saved before the option has no key at all.
		config:
			includeThreadReplies === undefined
				? rest
				: { ...rest, includeThreadReplies: parsed },
		connectionId: null,
		automationId: `automation-${triggerId}`,
		ownerUserId: "user-1",
	};
}

function envelope(event: { ts: string; thread_ts?: string }) {
	return {
		team_id: TEAM,
		event_id: `Ev-${event.ts}`,
		api_app_id: "A1",
		authorizations: [{ user_id: "UBOT", is_bot: true }],
		event: {
			type: "message",
			channel: CHANNEL,
			channel_type: "channel",
			user: "U1",
			text: "yesterday: shipped the thing",
			...event,
		},
	} as never;
}

describe("a Slack thread reply through processAutomationEvent", () => {
	beforeEach(() => {
		published.length = 0;
		recorded.length = 0;
		candidates = [
			messageTrigger("with-replies", true),
			messageTrigger("explicitly-off", false),
			messageTrigger("saved-before-option"),
		];
	});

	test("dispatches only the trigger that includes thread replies", async () => {
		const reply = envelope({
			ts: "1700000002.000200",
			thread_ts: "1700000001.000100",
		});
		expect(isAutomationEvent(reply)).toBe(true);

		const outcomes = await processAutomationEvent(reply);

		expect(outcomes).toMatchObject([
			{ status: "dispatched", matched: 1, considered: 3 },
		]);
		expect(published.map((m) => m.body.triggerId)).toEqual(["with-replies"]);
		// Keyed on the thread root, so a run in flight on the thread debounces
		// the replies that follow.
		expect(recorded.map((event) => event.resourceKey)).toEqual([
			`slack:${CHANNEL}:1700000001.000100`,
		]);
	});

	// A message that has replies arrives with thread_ts equal to its own ts.
	test("a thread root is a top-level message", async () => {
		await processAutomationEvent(
			envelope({ ts: "1700000004.000400", thread_ts: "1700000004.000400" }),
		);
		expect(published.map((m) => m.body.triggerId).sort()).toEqual([
			"explicitly-off",
			"saved-before-option",
			"with-replies",
		]);
	});

	test("a top-level message still dispatches every trigger", async () => {
		await processAutomationEvent(envelope({ ts: "1700000003.000300" }));
		expect(published.map((m) => m.body.triggerId).sort()).toEqual([
			"explicitly-off",
			"saved-before-option",
			"with-replies",
		]);
	});
});
