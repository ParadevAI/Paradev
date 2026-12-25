import { describe, expect, it } from "bun:test";
import {
	type BlankChatLaunchAttempt,
	type BlankChatLaunchRequest,
	runBlankChatLaunch,
} from "./blankChatLaunch";

function makeMinter() {
	let next = 0;
	return () => `id-${++next}`;
}

const BASE_REQUEST: BlankChatLaunchRequest = {
	hostUrl: "https://host.example",
	workspaceId: "ws-1",
	harness: "fx-acp",
	agentConfigId: "cfg-1",
	modelId: "opus",
	effortId: "high",
	modeId: "full-access",
	text: "hello",
};

describe("runBlankChatLaunch", () => {
	it("reuses the same ids and session when a failed prompt is resent with an identical request", async () => {
		const attemptRef: { current: BlankChatLaunchAttempt | null } = {
			current: null,
		};
		const mintId = makeMinter();
		const createdCommands: string[] = [];
		const promptCalls: {
			sessionId: string;
			commandId: string;
			clientId: string;
			text: string;
		}[] = [];
		let failPrompt = true;

		const run = (request: BlankChatLaunchRequest) =>
			runBlankChatLaunch({
				attemptRef,
				request,
				mintId,
				createSession: async ({ commandId }) => {
					createdCommands.push(commandId);
					return { sessionId: `sess-${createdCommands.length}` };
				},
				sendPrompt: async (input) => {
					promptCalls.push(input);
					if (failPrompt) {
						failPrompt = false;
						throw new Error("timeout");
					}
				},
			});

		await expect(run(BASE_REQUEST)).rejects.toThrow("timeout");
		expect(createdCommands).toHaveLength(1);
		expect(promptCalls).toHaveLength(1);

		const sessionId = await run({ ...BASE_REQUEST });
		expect(sessionId).toBe("sess-1");
		expect(createdCommands).toHaveLength(1);
		expect(promptCalls).toHaveLength(2);
		expect(promptCalls[1]).toEqual(promptCalls[0]);
		expect(attemptRef.current).toBeNull();
	});

	it("reuses createCommandId when createSession fails and the same request is resent", async () => {
		const attemptRef: { current: BlankChatLaunchAttempt | null } = {
			current: null,
		};
		const mintId = makeMinter();
		const createdCommands: string[] = [];
		let failCreate = true;

		const run = (request: BlankChatLaunchRequest) =>
			runBlankChatLaunch({
				attemptRef,
				request,
				mintId,
				createSession: async ({ commandId }) => {
					createdCommands.push(commandId);
					if (failCreate) {
						failCreate = false;
						throw new Error("timeout");
					}
					return { sessionId: "sess-1" };
				},
				sendPrompt: async () => {},
			});

		await expect(run(BASE_REQUEST)).rejects.toThrow("timeout");
		expect(await run({ ...BASE_REQUEST })).toBe("sess-1");
		expect(createdCommands).toEqual([createdCommands[0], createdCommands[0]]);
	});

	it.each<[string, Partial<BlankChatLaunchRequest>]>([
		["different text", { text: "second" }],
		["different modeId", { modeId: "ask" }],
		["different workspaceId", { workspaceId: "ws-2" }],
		["different hostUrl", { hostUrl: "https://host-2.example" }],
		["different harness", { harness: "claude-acp" }],
		["different agentConfigId", { agentConfigId: "cfg-2" }],
		["different modelId", { modelId: "sonnet" }],
		["different effortId", { effortId: "low" }],
	])("mints fresh ids and creates a new chat on %s", async (_label, patch) => {
		const attemptRef: { current: BlankChatLaunchAttempt | null } = {
			current: null,
		};
		const mintId = makeMinter();
		const createdCommands: string[] = [];
		const promptCommands: string[] = [];
		let failPrompt = true;

		const run = (request: BlankChatLaunchRequest) =>
			runBlankChatLaunch({
				attemptRef,
				request,
				mintId,
				createSession: async ({ commandId }) => {
					createdCommands.push(commandId);
					return { sessionId: `sess-${createdCommands.length}` };
				},
				sendPrompt: async ({ commandId }) => {
					promptCommands.push(commandId);
					if (failPrompt) {
						failPrompt = false;
						throw new Error("timeout");
					}
				},
			});

		await expect(run(BASE_REQUEST)).rejects.toThrow("timeout");
		expect(await run({ ...BASE_REQUEST, ...patch })).toBe("sess-2");
		expect(createdCommands).toHaveLength(2);
		expect(createdCommands[0]).not.toBe(createdCommands[1]);
		expect(promptCommands[0]).not.toBe(promptCommands[1]);
	});
});
