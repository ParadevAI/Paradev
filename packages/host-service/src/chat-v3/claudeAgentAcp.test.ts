import { describe, expect, it } from "bun:test";
import { dirname, join } from "node:path";

const agentRoot = dirname(
	Bun.resolveSync(
		"@agentclientprotocol/claude-agent-acp/package.json",
		import.meta.dir,
	),
);
interface Update {
	sessionUpdate: string;
	state?: string;
}

// The package exports only its stdio server, so the agent is loaded by path.
const { ClaudeAcpAgent } = (await import(
	join(agentRoot, "dist/v1/acp-agent.js")
)) as {
	ClaudeAcpAgent: new (
		client: { sessionUpdate(notification: { update: Update }): Promise<void> },
		logger: { log(): void; error(): void },
	) => {
		initialize(params: object): Promise<unknown>;
		sessions: Record<string, object>;
		runConsumer(session: object, params: object): Promise<void>;
	};
};

const SESSION_ID = "session-1";

async function updatesOfUnpromptedTurn(origin?: { kind: string }) {
	const updates: Update[] = [];
	const agent = new ClaudeAcpAgent(
		{
			sessionUpdate: async ({ update }) => {
				updates.push(update);
			},
		},
		{ log: () => {}, error: () => {} },
	);
	await agent.initialize({
		protocolVersion: 1,
		clientCapabilities: {
			_meta: {
				jetbrains: { air: { version: 1, capabilities: ["asyncTasks"] } },
			},
		},
	});
	const messages = [
		{
			type: "system",
			subtype: "session_state_changed",
			state: "running",
			session_id: SESSION_ID,
		},
		{
			type: "result",
			subtype: "success",
			is_error: false,
			result: "",
			num_turns: 1,
			stop_reason: "end_turn",
			total_cost_usd: 0,
			usage: { input_tokens: 0, output_tokens: 0 },
			modelUsage: {},
			permission_denials: [],
			session_id: SESSION_ID,
			...(origin ? { origin } : {}),
		},
		{
			type: "system",
			subtype: "session_state_changed",
			state: "idle",
			session_id: SESSION_ID,
		},
	];
	const session = {
		query: {
			close: () => {},
			next: async () => {
				const value = messages.shift();
				return value ? { done: false, value } : { done: true };
			},
		},
		cancelled: false,
		cancelController: new AbortController(),
		turnQueue: [],
		activeTurn: null,
		owedTrailingIdles: 0,
		toolUseCache: {},
		emittedToolCalls: new Set(),
		liveBackgroundTasks: new Map(),
		accumulatedModelUsage: {},
		configOptions: [],
		modes: { currentModeId: "default", availableModes: [] },
		settingsManager: { dispose: () => {} },
		abortController: new AbortController(),
		input: { end: () => {} },
		accumulatedUsage: {
			inputTokens: 0,
			outputTokens: 0,
			cachedReadTokens: 0,
			cachedWriteTokens: 0,
		},
		titles: { onTurnEnd: () => {} },
	};
	agent.sessions[SESSION_ID] = session;
	await agent.runConsumer(session, { sessionId: SESSION_ID });
	return updates;
}

describe("claude-agent-acp unprompted turns", () => {
	it.each([
		undefined,
		{ kind: "human" },
		{ kind: "task-notification" },
	])("completes the turn at its result, with origin %p", async (origin) => {
		const updates = await updatesOfUnpromptedTurn(origin);
		expect(updates).toContainEqual(
			expect.objectContaining({
				sessionUpdate: "async_task_state_update",
				state: "completed",
			}),
		);
	});
});
