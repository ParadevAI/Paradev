import { describe, expect, test } from "bun:test";
import type { AgentMessage, ToolCall } from "../../protocol/items";
import { emptySnapshot, type SessionSnapshot } from "../reducer/reducer";
import {
	hasOmittedBody,
	OUTLINE_TITLE_CHARS,
	outlineSnapshot,
	snapshotFromOutline,
	withItemBodies,
	withSettledBodies,
} from "./outline";

const toolCall: ToolCall = {
	id: "tool-1",
	kind: "tool_call",
	startedAtMs: 1,
	title: "x".repeat(OUTLINE_TITLE_CHARS + 50),
	toolKind: "execute",
	toolName: "Bash",
	status: "completed",
	content: [{ type: "text", text: "output" }],
	rawInput: { command: "ls" },
	rawOutput: { stdout: "a\nb" },
};

const agentMessage: AgentMessage = {
	id: "agent-1",
	kind: "agent_message",
	startedAtMs: 2,
	text: "y".repeat(OUTLINE_TITLE_CHARS + 50),
};

const snapshot: SessionSnapshot = {
	...emptySnapshot(),
	turns: new Map([["t1", { id: "t1", status: "completed", startedAtMs: 0 }]]),
	items: new Map([
		[toolCall.id, { item: toolCall, turnId: "t1" }],
		[agentMessage.id, { item: agentMessage, turnId: "t1" }],
	]),
	cursor: { epoch: 1, seq: 9 },
};

describe("outline", () => {
	test("strips tool call bodies and round-trips the rest in order", () => {
		const restored = snapshotFromOutline(outlineSnapshot(snapshot));
		const [tool, agent] = [...restored.items.values()];
		const outlined = tool?.item as ToolCall;

		expect(hasOmittedBody(outlined)).toBe(true);
		expect(outlined.content).toEqual([]);
		expect(outlined.rawInput).toBeUndefined();
		expect(outlined.rawOutput).toBeUndefined();
		expect(outlined.title).toHaveLength(OUTLINE_TITLE_CHARS + 1);
		expect(agent?.item).toBe(agentMessage);
		expect([...restored.turns.keys()]).toEqual(["t1"]);
		expect(restored.cursor).toEqual({ epoch: 1, seq: 9 });
	});

	test("keeps a missing permission of a plugin call, not the rest of its text", () => {
		const marker = "[paradev:missing-permission connection=c1 grant=7 at=9]";
		const failed: ToolCall = {
			...toolCall,
			content: [{ type: "text", text: `Lacks access. ${marker} long body` }],
		};
		const [stored] = outlineSnapshot({
			...snapshot,
			items: new Map([[failed.id, { item: failed, turnId: "t1" }]]),
		}).items;
		expect((stored?.item as ToolCall).content).toEqual([
			{ type: "text", text: marker },
		]);
	});

	test("fills a body only while the row still waits for one", () => {
		const outlined = snapshotFromOutline(outlineSnapshot(snapshot));
		const filled = withItemBodies(outlined, [{ item: toolCall, turnId: "t1" }]);
		expect(filled.items.get(toolCall.id)?.item).toBe(toolCall);

		const live = { ...toolCall, status: "failed" as const };
		const updated: SessionSnapshot = {
			...outlined,
			items: new Map(outlined.items).set(toolCall.id, {
				item: live,
				turnId: "t1",
			}),
		};
		expect(
			withItemBodies(updated, [{ item: toolCall, turnId: "t1" }]).items.get(
				toolCall.id,
			)?.item,
		).toBe(live);
	});

	test("takes another copy's body only for a call that ended the same way", () => {
		const outlined = snapshotFromOutline(outlineSnapshot(snapshot));
		const fill = (status: ToolCall["status"]) =>
			withSettledBodies(outlined, [
				{ item: { ...toolCall, status }, turnId: "t1" },
			]);
		expect(fill("completed").items.get(toolCall.id)?.item).toEqual(toolCall);
		expect(fill("running")).toBe(outlined);
	});
});

test("a legacy named tool keeps its identity when an outlined body arrives", () => {
	const item: ToolCall = {
		...toolCall,
		toolName: "mcp__tracker__issues__read",
		content: [],
		rawOutput: { content: [{ type: "text", text: "Issue 12" }] },
	};
	const stored = { item, turnId: "t1" };
	const outlined = snapshotFromOutline(
		outlineSnapshot({
			...snapshot,
			items: new Map([[item.id, stored]]),
		}),
	);
	const expected = {
		toolKind: "other",
		mcpServer: { name: "tracker", tool: "issues__read" },
	};
	expect(outlined.items.get(item.id)?.item).toMatchObject({
		...expected,
		content: [],
	});
	expect(
		withItemBodies(outlined, [stored]).items.get(item.id)?.item,
	).toMatchObject({
		...expected,
		content: [{ type: "text", text: "Issue 12" }],
	});
});
