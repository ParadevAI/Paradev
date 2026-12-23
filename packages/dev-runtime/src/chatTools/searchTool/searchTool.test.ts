import { describe, expect, test } from "bun:test";
import type {
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { type ChatSearch, chatSearchExtension } from "./searchTool.ts";

const HIT = {
	chat: "Offsite team",
	messageId: "11111111-2222-4333-8444-555555555555",
	author: "Bob",
	at: "2026-12-01T09:01:00.000Z",
	snippet: "…decided on Lisbon for the offsite.",
};

function tools(search: Partial<ChatSearch>) {
	const registered = new Map<string, ToolDefinition>();
	chatSearchExtension(search as ChatSearch)({
		registerTool: (tool: ToolDefinition) =>
			void registered.set(tool.name, tool),
	} as unknown as ExtensionAPI);
	const run = async (name: string, params: Record<string, unknown>) =>
		(
			(
				await registered
					.get(name)!
					.execute("call-1", params as never, undefined, undefined, {} as never)
			).content[0] as { text: string }
		).text;
	return { registered, run };
}

describe("the chat search tools", () => {
	test("search_chats says what it finds is for this turn, and how to keep it", () => {
		const { registered } = tools({});
		expect([...registered.keys()]).toEqual([
			"search_chats",
			"read_chat_around",
		]);
		expect(registered.get("search_chats")?.description).toContain(
			"context for this turn",
		);
	});

	test("search_chats passes the words, limit and cursor, and lists each hit with how to page on", async () => {
		const asked: unknown[] = [];
		const { run } = tools({
			search: async (query, options) => {
				asked.push({ query, ...options });
				return { hits: [HIT], next: "cursor-2" };
			},
		});
		const text = await run("search_chats", {
			query: " lisbon offsite ",
			limit: 3,
			before: "cursor-1",
		});
		expect(asked).toEqual([
			{ query: "lisbon offsite", limit: 3, before: "cursor-1" },
		]);
		expect(text).toBe(
			[
				"- 2026-12-01 09:01, Offsite team, Bob (id 11111111-2222-4333-8444-555555555555): …decided on Lisbon for the offsite.",
				"",
				'More hits: call search_chats again with before "cursor-2".',
			].join("\n"),
		);
	});

	test("search_chats says when nothing was found", async () => {
		const { run } = tools({
			search: async () => ({ hits: [], next: null }),
		});
		expect(await run("search_chats", { query: "tokyo" })).toStartWith(
			"No messages found",
		);
	});

	test("read_chat_around passes the counts and marks the message it was given", async () => {
		const asked: unknown[] = [];
		const { run } = tools({
			around: async (messageId, options) => {
				asked.push({ messageId, ...options });
				return {
					chat: "Offsite team",
					messages: [
						{
							id: "0a2b3c4d-0000-4000-8000-000000000000",
							author: "Alice",
							text: "Where to?",
							at: "2026-12-01T09:00:00.000Z",
						},
						{
							id: "1a2b3c4d-0000-4000-8000-000000000000",
							author: "Bob",
							text: "Lisbon.",
							at: "2026-12-01T09:01:00.000Z",
						},
					],
				};
			},
		});
		const text = await run("read_chat_around", {
			messageId: "#1a2b3c4d",
			before: 1,
			after: 0,
		});
		expect(asked).toEqual([{ messageId: "#1a2b3c4d", before: 1, after: 0 }]);
		expect(text).toBe(
			[
				"In Offsite team:",
				"  2026-12-01 09:00 Alice #0a2b3c4d: Where to?",
				"> 2026-12-01 09:01 Bob #1a2b3c4d: Lisbon.",
			].join("\n"),
		);
	});
});
