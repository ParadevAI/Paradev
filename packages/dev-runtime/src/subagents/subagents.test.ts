import { describe, expect, test } from "bun:test";
import type { ExtensionAPI, ToolDefinition } from "@superset_sh/harness/embed";
import type { BackgroundHost, TaskRecord } from "../background/index.ts";
import {
	AGENT_TYPES,
	agentEnd,
	agentStartNote,
	type BackgroundSession,
	createSubagents,
	inTurnResult,
	rolePrompt,
	type SubagentActions,
} from "./index.ts";

function setup(canBackground = true, sessions?: BackgroundSession[]) {
	const records: TaskRecord[] = [];
	const sessionMessages: { id: string; message: string }[] = [];
	const started: Parameters<SubagentActions["start"]>[0][] = [];
	const messages: Parameters<SubagentActions["message"]>[0][] = [];
	const waited: string[] = [];
	const actions: SubagentActions = {
		async start(input) {
			started.push(input);
			const id = `agent-${started.length}`;
			records.unshift({
				id,
				...(input.name ? { name: input.name } : {}),
				kind: "agent",
				sessionId: "s1",
				description: input.description,
				agentType: input.type,
				background: input.background,
				status: "running",
				startedAt: new Date().toISOString(),
			});
			return { id };
		},
		async message(input) {
			messages.push(input);
			const record = records.find((r) => r.id === input.id)!;
			if (record.status === "running") return "queued";
			record.status = "running";
			return "started";
		},
		...(sessions
			? {
					sessions: async () => sessions,
					async messageSession(input) {
						sessionMessages.push(input);
						const session = sessions.find((s) => s.id === input.id)!;
						if (session.paused) throw new Error(`${session.name} is paused`);
						return session.running ? "queued" : "started";
					},
				}
			: {}),
	};
	const host: BackgroundHost = {
		start: async () => true,
		stop: async () => undefined,
		get: async (ref) => records.find((r) => r.id === ref || r.name === ref),
		inChat: async () => records,
		running: async () => 0,
	};
	const tools = new Map<string, ToolDefinition>();
	createSubagents({
		actions,
		background: host,
		canBackground,
		waitFor: (id) => void waited.push(id),
	}).extension({
		registerTool: (tool: ToolDefinition) => void tools.set(tool.name, tool),
	} as unknown as ExtensionAPI);
	const call = async (name: string, params: Record<string, unknown>) => {
		const result = await tools
			.get(name)!
			.execute("call-1", params as never, undefined, undefined, {} as never);
		return (result.content as { text: string }[])[0]!.text;
	};
	return { records, started, messages, sessionMessages, waited, call, tools };
}

describe("agents", () => {
	test("offers the four types, each with its role and tools", () => {
		expect(AGENT_TYPES.map((a) => [a.name, a.tools])).toEqual([
			["researcher", ["read", "ls", "grep", "dev", "mcp"]],
			["planner", ["read", "ls", "grep", "dev"]],
			["writer", ["read", "ls", "grep", "write", "edit"]],
			["reviewer", ["read", "ls", "grep", "dev"]],
		]);
		const prompt = rolePrompt(AGENT_TYPES[1]!, {
			scratch: "/tmp/dev-agents/g1",
			read: ["/agent/apps", "/agent/skills"],
		});
		expect(prompt).toStartWith("You are a planner helping a Dev");
		expect(prompt).toContain(
			"Your scratch folder is /tmp/dev-agents/g1: relative paths start there",
		);
		expect(prompt).toContain("You are a planner. Turn the task into steps");
	});

	test("by default an agent works in the background: its id at once, its task as its first input", async () => {
		const s = setup();
		const text = await s.call("agent", {
			description: "flights to Goa",
			prompt: "find the cheapest flights to Goa",
			name: "flights",
		});
		expect(text).toStartWith(
			"Agent flights (agent-1) (researcher) is working in the background. You'll get a notice when it ends",
		);
		expect(s.started).toEqual([
			{
				toolCallId: "call-1",
				type: "researcher",
				description: "flights to Goa",
				name: "flights",
				prompt: "Task: find the cheapest flights to Goa",
				background: true,
			},
		]);
		expect(s.waited).toEqual([]);
		expect(s.tools.get("list_agents")?.exposure).toBe("deferred");
	});

	test("kept in the turn, or in a turn that can't move work to the background, the step waits for it", async () => {
		const s = setup(false);
		const text = await s.call("agent", {
			description: "plan",
			prompt: "plan it",
			subagent_type: "planner",
		});
		expect(text).toStartWith(
			"Agent agent-1 (planner) is working in this turn. Its result comes before your next step",
		);
		expect(s.started[0]?.background).toBe(false);
		expect(s.waited).toEqual(["agent-1"]);
	});

	test("refuses calls it can't run", async () => {
		const s = setup();
		await expect(
			s.call("agent", {
				description: "x",
				prompt: "x",
				subagent_type: "scout",
			}),
		).rejects.toThrow('Unknown subagent_type "scout"');
		await expect(
			s.call("agent", { description: "x", prompt: "  " }),
		).rejects.toThrow("needs a prompt");
		await expect(
			s.call("agent", { description: "x", prompt: "x", name: "1bad name" }),
		).rejects.toThrow("A name is letters");
		await s.call("agent", { description: "x", prompt: "x", name: "hotels" });
		await expect(
			s.call("agent", { description: "y", prompt: "y", name: "hotels" }),
		).rejects.toThrow("An agent called hotels is working already");
	});

	test("send_message queues for a working agent and gives an ended one its next run", async () => {
		const s = setup();
		await s.call("agent", {
			description: "hotels",
			prompt: "x",
			name: "hotels",
		});
		expect(
			await s.call("send_message", {
				to: "hotels",
				message: "Only by the beach",
			}),
		).toBe(
			"Message queued for hotels (agent-1): it reads it before its next step.",
		);
		s.records[0]!.status = "completed";
		expect(
			await s.call("send_message", {
				to: "agent-1",
				message: "Now under €100",
			}),
		).toContain("picked it up and is working in the background");
		expect(s.messages.map((m) => m.message)).toEqual([
			"Only by the beach",
			"Now under €100",
		]);
		await expect(
			s.call("send_message", { to: "nope", message: "hi" }),
		).rejects.toThrow("No agent nope in this chat. Agents: hotels");
	});

	test("list_agents shows where each stands", async () => {
		const s = setup();
		expect(await s.call("list_agents", {})).toBe("No agents in this chat.");
		await s.call("agent", {
			description: "plan the week",
			prompt: "x",
			subagent_type: "planner",
		});
		expect(await s.call("list_agents", {})).toMatch(
			/^- agent-1 · planner · working in the background · started \d+ s ago · plan the week$/,
		);
		s.records[0]!.status = "stopped";
		expect(await s.call("list_agents", {})).toContain(
			"agent-1 · planner · stopped",
		);
	});
});

describe("the Dev's background commands and monitors", () => {
	test("list_agents lists the ones still running after the agents: id, kind, since when, and what for", async () => {
		const s = setup();
		const since = (ms: number) => new Date(Date.now() - ms).toISOString();
		const job = (over: Partial<TaskRecord>): TaskRecord => ({
			id: "j_1",
			kind: "shell",
			sessionId: "s1",
			description: "the build",
			background: true,
			status: "running",
			startedAt: since(3 * 60_000),
			...over,
		});
		s.records.push(
			job({}),
			job({ id: "j_2", kind: "monitor", description: "errors in the log" }),
			job({ id: "j_3", status: "completed", description: "old" }),
		);
		expect(await s.call("list_agents", {})).toBe(
			[
				"- j_1 · command · running for 3 min · the build",
				"- j_2 · monitor · running for 3 min · errors in the log",
			].join("\n"),
		);
		await s.call("agent", { description: "plan the week", prompt: "x" });
		const lines = (await s.call("list_agents", {})).split("\n");
		expect(lines).toHaveLength(3);
		expect(lines[0]).toStartWith("- agent-1 · researcher");
	});
});

describe("a chat session's background sessions", () => {
	const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
	const taskUpdates = (over: Partial<BackgroundSession> = {}) => ({
		id: "s-task",
		name: "Task updates",
		paused: false,
		running: false,
		lastEndedAt: ago(3 * 60_000),
		lastText: "Added the totals to the report.",
		...over,
	});

	test("list_agents lists them after the agents, with their state and last turn's final text", async () => {
		const s = setup(true, [
			taskUpdates(),
			taskUpdates({
				id: "s-ci",
				name: "CI",
				running: true,
				lastEndedAt: undefined,
				lastText: undefined,
			}),
			taskUpdates({ id: "s-old", name: "Old", paused: true }),
		]);
		await s.call("agent", { description: "plan the week", prompt: "x" });
		const lines = (await s.call("list_agents", {})).split("\n");
		expect(lines).toHaveLength(4);
		expect(lines[0]).toStartWith("- agent-1 · researcher");
		expect(lines.slice(1)).toEqual([
			'- Task updates (s-task) · background session · idle · last turn ended 3 min ago: "Added the totals to the report."',
			"- CI (s-ci) · background session · a turn runs now · no turn ended yet",
			'- Old (s-old) · background session · paused, takes no message · last turn ended 3 min ago: "Added the totals to the report."',
		]);
	});

	test("a long last text is cut short, on one line", async () => {
		const s = setup(true, [
			taskUpdates({ lastText: `a\n\nb ${"x".repeat(600)}` }),
		]);
		const listed = await s.call("list_agents", {});
		expect(listed).toContain('ago: "a b xxx');
		expect(listed).toContain("… (104 more characters cut)");
		expect(listed.split("\n")).toHaveLength(1);
	});

	test("with no agents, list_agents still lists them", async () => {
		const s = setup(true, [taskUpdates()]);
		expect(await s.call("list_agents", {})).toStartWith(
			"- Task updates (s-task) · background session · idle",
		);
	});

	test("send_message reaches one by id or name: queued for a running turn, or a turn of its own", async () => {
		const s = setup(true, [
			taskUpdates(),
			taskUpdates({ id: "s-ci", name: "CI", running: true }),
		]);
		expect(
			await s.call("send_message", { to: "Task updates", message: "Status?" }),
		).toBe(
			"Background session Task updates (s-task) took your message in a turn of its own. You'll get a notice with its answer when that turn ends: don't wait for it, check on it or guess what it will say. Tell people in a line what you asked, then end the turn or carry on with other work.",
		);
		expect(
			await s.call("send_message", { to: "s-ci", message: "Stop the deploy" }),
		).toBe(
			"Message queued for background session CI (s-ci): the turn there reads it before its next step, and you'll get a notice with its answer when that turn ends.",
		);
		expect(s.sessionMessages).toEqual([
			{ id: "s-task", message: "Status?" },
			{ id: "s-ci", message: "Stop the deploy" },
		]);
	});

	test("send_message to a paused one says why it takes no message", async () => {
		const s = setup(true, [taskUpdates({ paused: true })]);
		await expect(
			s.call("send_message", { to: "s-task", message: "hi" }),
		).rejects.toThrow("Task updates is paused");
	});

	test("an unknown target names the agents and background sessions there are", async () => {
		const s = setup(true, [taskUpdates()]);
		await expect(
			s.call("send_message", { to: "nope", message: "hi" }),
		).rejects.toThrow(
			"No agent nope in this chat. There are no agents. Background sessions: Task updates (s-task)",
		);
		await s.call("agent", { description: "x", prompt: "x", name: "hotels" });
		await expect(
			s.call("send_message", { to: "nope", message: "hi" }),
		).rejects.toThrow(
			"No agent nope in this chat. Agents: hotels. Background sessions: Task updates (s-task)",
		);
	});

	test("a session that can't reach them gets no such agent", async () => {
		const s = setup(false);
		await expect(
			s.call("send_message", { to: "s-task", message: "hi" }),
		).rejects.toThrow("No agent s-task in this chat. There are none.");
		expect(await s.call("list_agents", {})).toBe("No agents in this chat.");
	});
});

describe("an agent's results", () => {
	const run = {
		id: "a1",
		name: "flights",
		type: "researcher",
		description: "flights to Goa",
		output: "Cheapest: the 12th",
		steps: 3,
		ms: 20_000,
	};

	test("a background run ends in a notice with its result and usage", () => {
		expect(agentEnd({ ...run, status: "completed" })).toEqual({
			status: "completed",
			summary: 'Agent "flights to Goa" finished',
			result: "Cheapest: the 12th",
			usage: "3 steps, 20 s",
		});
		expect(
			agentEnd({ ...run, status: "failed", error: "Stopped after 60 steps" }),
		).toMatchObject({
			summary: 'Agent "flights to Goa" failed: Stopped after 60 steps',
			result:
				"Failed: Stopped after 60 steps\n\nWhat it had so far:\nCheapest: the 12th",
		});
		expect(
			agentEnd({ ...run, status: "lost", error: "its run never started" }),
		).toMatchObject({
			status: "lost",
			result:
				"What it did is kept: `send_message` to flights picks it up again.",
		});
	});

	test("a run kept in the turn gives its result and how to follow up", () => {
		expect(inTurnResult({ ...run, status: "completed" })).toBe(
			"Cheapest: the 12th\n\n(agent flights (a1): 3 steps, 20 s; `send_message` to it for a follow-up)",
		);
	});
});

describe("an agent call cut off by a step that stopped", () => {
	const actions = (found: { id: string; inTurn: boolean } | null) =>
		({ findStarted: async () => found }) as unknown as SubagentActions;

	test("an agent kept in the turn is waited for, so its result comes before the next step", async () => {
		const waited: string[] = [];
		expect(
			await agentStartNote(
				actions({ id: "a1", inTurn: true }),
				"call-1",
				(id) => waited.push(id),
			),
		).toBe(
			"it started the agent (id a1), which works in this turn: its result comes before your next step. Do not start it again.",
		);
		expect(waited).toEqual(["a1"]);
	});

	test("one in the background, or none, is not waited for", async () => {
		const waited: string[] = [];
		const wait = (id: string) => waited.push(id);
		expect(
			await agentStartNote(actions({ id: "a1", inTurn: false }), "c", wait),
		).toBe("it started the agent (id a1). Do not start it again.");
		expect(await agentStartNote(actions(null), "c", wait)).toBe(
			"it did not start an agent.",
		);
		expect(waited).toEqual([]);
	});
});
