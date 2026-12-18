import { describe, expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { OPERATIONS } from "../index";
import { triggerEventsList } from "./events";
import { triggersList } from "./list";

const CHAT = "11111111-1111-4111-8111-111111111111";
const DEV = "22222222-2222-4222-8222-222222222222";
const TRIGGER = "33333333-3333-4333-8333-333333333333";

function contextRecording() {
	const calls: Record<string, unknown> = {};
	const page = { items: [], nextCursor: null };
	const ctx = {
		organizationId: "org-1",
		api: {
			chats: {
				triggersList: {
					query: async (input: unknown) => {
						calls.triggersList = input;
						return page;
					},
				},
				triggerEventsList: {
					query: async (input: unknown) => {
						calls.triggerEventsList = input;
						return page;
					},
				},
			},
		},
	} as unknown as ToolContext;
	return { calls, ctx };
}

describe("trigger operations", () => {
	test("are both a CLI command and an MCP tool", () => {
		const shared = OPERATIONS.map((operation) => ({
			name: operation.name,
			cli: operation.cli.join(" "),
		}));
		expect(shared).toContainEqual({
			name: "triggers_list",
			cli: "triggers list",
		});
		expect(shared).toContainEqual({
			name: "trigger_events_list",
			cli: "triggers events",
		});
	});

	test("triggers_list asks the active organization with the chat, Dev and paused filters", async () => {
		const { calls, ctx } = contextRecording();
		await triggersList.run(
			triggersList.input.parse({
				chatId: CHAT,
				devId: DEV,
				paused: false,
				limit: 10,
				cursor: "abc",
			}),
			ctx,
		);
		expect(calls.triggersList).toEqual({
			organizationId: "org-1",
			groupId: CHAT,
			devId: DEV,
			paused: false,
			limit: 10,
			cursor: "abc",
		});
	});

	test("trigger_events_list passes the trigger, status and a date-only since", async () => {
		const { calls, ctx } = contextRecording();
		await triggerEventsList.run(
			triggerEventsList.input.parse({
				triggerId: TRIGGER,
				status: "handled",
				since: "2026-12-01",
			}),
			ctx,
		);
		expect(calls.triggerEventsList).toEqual({
			organizationId: "org-1",
			triggerId: TRIGGER,
			status: "handled",
			since: "2026-12-01T00:00:00Z",
		});
	});

	test("trigger_events_list needs a trigger or a chat", () => {
		expect(triggerEventsList.input.safeParse({}).success).toBe(false);
		expect(triggerEventsList.input.safeParse({ chatId: CHAT }).success).toBe(
			true,
		);
	});
});
