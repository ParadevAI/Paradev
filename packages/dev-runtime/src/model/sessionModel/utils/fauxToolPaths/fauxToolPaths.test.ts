import { expect, test } from "bun:test";
import {
	helperStep,
	ownerNoteStep,
	toolPathStep,
	waitedStep,
} from "./fauxToolPaths.ts";

test("the instructions answer reads past a heading inside AGENTS.md", () => {
	const context = {
		messages: [
			{
				role: "system",
				sections: {
					owner:
						"## Your owner's instructions\n\nFile: /agent/AGENTS.md.\n\n## Replying in chats\n\nUse `reply`.\nSign off with KIWI.",
					next: "## Your connected apps\n\nNone.",
				},
			},
		],
	};
	const step = toolPathStep(context, "what do your instructions say", []);
	expect(step?.content).toEqual([
		expect.objectContaining({
			text: "My instructions end with: Sign off with KIWI.",
		}),
	]);
});

const tools = (names: string[]) => ({
	role: "system",
	toolsAdded: names.map((name) => ({ name })),
});

test("a function turn's step is told apart by its agent tool", () => {
	const step = toolPathStep(
		{ messages: [tools(["bash", "agent", "send_message"])] },
		"start helper scout: find the rent",
		[],
	);
	expect(step?.content).toEqual([
		expect.objectContaining({
			name: "agent",
			arguments: expect.objectContaining({
				name: "scout",
				prompt: "find the rent",
			}),
		}),
	]);
});

test("start helper starts it in the background; with and wait it keeps it in the turn and replies with what came back", () => {
	const background = toolPathStep(
		{ messages: [tools(["bash", "agent"])] },
		"start helper scout: find the rent",
		[],
	);
	expect(background?.content).toEqual([
		expect.objectContaining({
			name: "agent",
			arguments: expect.not.objectContaining({ run_in_background: false }),
		}),
	]);
	const message = "start helper sleeper and wait: run: sleep 170";
	const kept = toolPathStep(
		{ messages: [tools(["bash", "agent"])] },
		message,
		[],
	);
	expect(kept?.content).toEqual([
		expect.objectContaining({
			name: "agent",
			arguments: expect.objectContaining({
				name: "sleeper",
				prompt: "run: sleep 170",
				run_in_background: false,
			}),
		}),
	]);
	const moved = toolPathStep(
		{ messages: [tools(["bash", "agent"])] },
		message,
		["Moved to the background after 2 minutes.\n\nmore"],
	);
	expect(moved?.content).toEqual([
		expect.objectContaining({
			text: "Helper sleeper: Moved to the background after 2 minutes.",
		}),
	]);
});

test("a helper whose task says run runs the command with its timeout, then answers with its output", () => {
	const task = {
		role: "user",
		content: "Task: run with timeout 240000: sleep 170 && echo woke",
	};
	expect(helperStep({ messages: [task] })?.content).toEqual([
		expect.objectContaining({
			name: "bash",
			arguments: { command: "sleep 170 && echo woke", timeout: 240000 },
		}),
	]);
	expect(
		helperStep({
			messages: [{ role: "user", content: "Task: run: ls" }],
		})?.content,
	).toEqual([
		expect.objectContaining({ name: "bash", arguments: { command: "ls" } }),
	]);
	const done = helperStep({
		messages: [
			task,
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [{ type: "text", text: "woke\n" }] },
		],
	});
	expect(done?.content).toEqual([
		expect.objectContaining({ text: "Done: woke" }),
	]);
});

test("a slow helper works before it answers with what its Dev told it", () => {
	const working = helperStep({
		messages: [{ role: "user", content: "Task: slowly count the files" }],
	});
	expect(working?.stopReason).toBe("toolUse");
	const told = helperStep({
		messages: [
			{ role: "user", content: "Task: slowly count the files" },
			...Array.from({ length: 5 }, () => [
				{ role: "assistant", content: [] },
				{ role: "toolResult", content: [] },
			]).flat(),
			{ role: "user", content: "Message from your Dev:\nonly .ts files" },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
		],
	});
	expect(told?.content).toEqual([
		expect.objectContaining({
			text: "Done: slowly count the files (heard: only .ts files)",
		}),
	]);
	expect(
		helperStep({ messages: [{ role: "user", content: "## New message" }] }),
	).toBeUndefined();
});

test("a background notice reads the output file, then is answered with each ended task's result", () => {
	const notice = [
		"## Background notice",
		"<task-notification>",
		"<task-id>j_1</task-id>",
		'<summary>Command "echo a" exited with code 0</summary>',
		"<output-file>/tmp/dev-jobs/sessions/s/j_1.log</output-file>",
		"<result>done in e2</result>",
		"</task-notification>",
		"<task-notification>",
		'<summary>Agent "scout" was stopped</summary>',
		"</task-notification>",
	].join("\n");
	expect(toolPathStep({ messages: [] }, notice, [])?.content).toEqual([
		expect.objectContaining({
			name: "read",
			arguments: { path: "/tmp/dev-jobs/sessions/s/j_1.log" },
		}),
	]);
	const step = toolPathStep({ messages: [] }, notice, ["e1 started\ne2"]);
	expect(step?.content).toEqual([
		expect.objectContaining({
			arguments: {
				text: 'Background work ended: done in e2; Agent "scout" was stopped. Its log starts: e1 started',
			},
		}),
	]);
});

test("a deferred tool is loaded with tool_search before it is called", () => {
	const context = { messages: [tools(["bash", "agent", "tool_search"])] };
	const first = toolPathStep(context, "list helpers", []);
	expect(first?.content).toEqual([
		expect.objectContaining({ name: "tool_search" }),
	]);
	const second = toolPathStep(context, "list helpers", [
		"Loaded 3 tools. They are available from your next call:",
	]);
	expect(second?.content).toEqual([
		expect.objectContaining({ name: "list_agents" }),
	]);
	const loaded = {
		messages: [tools(["bash", "agent", "task_stop"])],
	};
	expect(toolPathStep(loaded, "stop scout", [])?.content).toEqual([
		expect.objectContaining({
			name: "task_stop",
			arguments: { task_id: "scout" },
		}),
	]);
});

test("a turn that kept a helper replies with what came of it, as a function turn gets it", () => {
	const asked = {
		role: "user",
		content: "## New message\n\nstart helper sleeper and wait: run: sleep 170",
	};
	const moved = {
		role: "user",
		content:
			"(Agents you kept in this turn: what came of them. This is the system, not a message from anyone in the chat.)\n\nThis took over 2 min, so agent sleeper moved to the background and keeps working.\n\n(agent a: 3 steps, 120 s)",
	};
	expect(waitedStep({ messages: [asked, moved] }, [])?.content).toEqual([
		expect.objectContaining({
			name: "reply",
			arguments: {
				text: "Helper sleeper: This took over 2 min, so agent sleeper moved to the background and keeps working.",
			},
		}),
	]);
	expect(waitedStep({ messages: [asked, moved] }, ["sent"])?.content).toEqual([
		expect.objectContaining({ text: "" }),
	]);
});

test("a turn that kept a planner goes on to a writer, then replies with what the writer wrote", () => {
	const waited = (result: string) => ({
		role: "user",
		content: `(Agents you kept in this turn: what came of them. This is the system, not a message from anyone in the chat.)\n\n${result}\n\n(agent a: 1 steps, 1 s)`,
	});
	const asked = {
		role: "user",
		content: "## New message\n\nplan a picnic with subagents",
	};
	const afterPlan = waitedStep(
		{ messages: [asked, waited("Done: Plan this")] },
		[],
	);
	expect(afterPlan?.content).toEqual([
		expect.objectContaining({
			name: "agent",
			arguments: expect.objectContaining({
				prompt: "Write this plan up for the chat: Done: Plan this",
				run_in_background: false,
			}),
		}),
	]);
	const afterWrite = waitedStep(
		{
			messages: [
				asked,
				waited("Done: Plan this"),
				waited("Done: Write this plan up"),
			],
		},
		[],
	);
	expect(afterWrite?.content).toEqual([
		expect.objectContaining({
			name: "reply",
			arguments: { text: "Done: Write this plan up" },
		}),
	]);
});

test("connect twice calls the app's authenticate tool twice in one step", () => {
	const context = { messages: [tools(["bash", "agent", "tool_search"])] };
	const step = toolPathStep(context, "connect twice linear", [
		"Loaded 1 tool: mcp__superset_linear__authenticate",
	]);
	expect(step?.content).toEqual([
		expect.objectContaining({ name: "mcp__superset_linear__authenticate" }),
		expect.objectContaining({ name: "mcp__superset_linear__authenticate" }),
	]);
});

test("quote me replies with replyTo set to the message id the input names", () => {
	const context = { messages: [tools(["bash", "agent", "reply"])] };
	const message =
		"## New message\nFrom: Local Admin\nMessage id: #1a2b3c4d\n\nquote me: noted";
	expect(toolPathStep(context, message, [])?.content).toEqual([
		expect.objectContaining({
			name: "reply",
			arguments: { text: "noted", replyTo: "#1a2b3c4d" },
		}),
	]);
});

test("a background command with a timeout starts in the background with that limit", () => {
	const context = { messages: [tools(["bash"])] };
	expect(
		toolPathStep(context, "in the background with timeout 2000: sleep 30", [])
			?.content,
	).toEqual([
		expect.objectContaining({
			name: "bash",
			arguments: {
				command: "sleep 30",
				run_in_background: true,
				timeout: 2000,
			},
		}),
	]);
});

test("a note about the owner is saved where update_owner_notes is offered, and refused where it is not", () => {
	const message = "## New message\n\nnote about my owner: likes tea";
	const offered = { messages: [tools(["bash", "update_owner_notes"])] };
	expect(ownerNoteStep(offered, message, [])?.content).toEqual([
		expect.objectContaining({
			name: "update_owner_notes",
			arguments: { text: "likes tea" },
		}),
	]);
	const missing = { messages: [tools(["bash"])] };
	expect(ownerNoteStep(missing, message, [])?.content).toEqual([
		expect.objectContaining({
			text: "I can't change my owner's notes here.",
		}),
	]);
	expect(ownerNoteStep(offered, "## New message\n\nhello", [])).toBeUndefined();
});

test("search chats: calls search_chats where the turn offers it, else dev chat search in the box, and replies with what it found", () => {
	const withTool = toolPathStep(
		{ messages: [tools(["bash", "search_chats"])] },
		"search chats: lisbon offsite",
		[],
	);
	expect(withTool?.content).toEqual([
		expect.objectContaining({
			name: "search_chats",
			arguments: { query: "lisbon offsite" },
		}),
	]);
	const inBox = toolPathStep(
		{ messages: [tools(["bash"])] },
		"search chats: it's lisbon",
		[],
	);
	expect(inBox?.content).toEqual([
		expect.objectContaining({
			name: "bash",
			arguments: { command: `dev chat search 'it'\\''s lisbon'` },
		}),
	]);
	const found = toolPathStep(
		{ messages: [tools(["bash", "search_chats"])] },
		"search chats: lisbon",
		["- 2026-12-01 09:01, Offsite team, Bob (id 1): …on Lisbon.\n\nMore hits"],
	);
	expect(found?.content).toEqual([
		expect.objectContaining({
			text: "Found in past chats: - 2026-12-01 09:01, Offsite team, Bob (id 1): …on Lisbon. More hits",
		}),
	]);
});

test("report event: calls report_event with its status and note, then ends without a reply", () => {
	const message =
		"## Automation\nAutomation: PR review\n\nreport event: did Commented on the PR";
	const step = toolPathStep({ messages: [] }, message, []);
	expect(step?.content).toEqual([
		expect.objectContaining({
			name: "report_event",
			arguments: { status: "did", note: "Commented on the PR" },
		}),
	]);
	const after = toolPathStep({ messages: [] }, message, ["Reported"]);
	expect(after?.content).toEqual([expect.objectContaining({ text: "" })]);
});
