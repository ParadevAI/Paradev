import { describe, expect, it } from "bun:test";
import {
	type BlankChatLaunchAttempt,
	runBlankChatLaunch,
} from "./blankChatLaunch";

function makeMinter() {
	let next = 0;
	return () => `id-${++next}`;
}

describe("runBlankChatLaunch", () => {
	it("reuses the same ids and session when a failed prompt is resent with the same text", async () => {
		const attemptRef: { current: BlankChatLaunchAttempt | null } = {
			current: null,
		};
		const mintId = makeMinter();
		const createdCommands: string[] = [];
		const promptCalls: {
			sessionId: string;
			commandId: string;
			clientId: string;
		}[] = [];
		let failPrompt = true;

		const run = (text: string) =>
			runBlankChatLaunch({
				attemptRef,
				text,
				mintId,
				createSession: async (commandId) => {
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

		await expect(run("hello")).rejects.toThrow("timeout");
		expect(createdCommands).toHaveLength(1);
		expect(promptCalls).toHaveLength(1);

		const sessionId = await run("hello");
		expect(sessionId).toBe("sess-1");
		expect(createdCommands).toHaveLength(1);
		expect(promptCalls).toHaveLength(2);
		expect(promptCalls[1]).toEqual(promptCalls[0]);
		expect(attemptRef.current).toBeNull();
	});

	it("reuses createCommandId when createSession fails and the same text is resent", async () => {
		const attemptRef: { current: BlankChatLaunchAttempt | null } = {
			current: null,
		};
		const mintId = makeMinter();
		const createdCommands: string[] = [];
		let failCreate = true;

		const run = (text: string) =>
			runBlankChatLaunch({
				attemptRef,
				text,
				mintId,
				createSession: async (commandId) => {
					createdCommands.push(commandId);
					if (failCreate) {
						failCreate = false;
						throw new Error("timeout");
					}
					return { sessionId: "sess-1" };
				},
				sendPrompt: async () => {},
			});

		await expect(run("hello")).rejects.toThrow("timeout");
		expect(await run("hello")).toBe("sess-1");
		expect(createdCommands).toEqual([createdCommands[0], createdCommands[0]]);
	});

	it("mints fresh ids when different text is sent after a failure", async () => {
		const attemptRef: { current: BlankChatLaunchAttempt | null } = {
			current: null,
		};
		const mintId = makeMinter();
		const createdCommands: string[] = [];
		const promptCommands: string[] = [];
		let failPrompt = true;

		const run = (text: string) =>
			runBlankChatLaunch({
				attemptRef,
				text,
				mintId,
				createSession: async (commandId) => {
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

		await expect(run("first")).rejects.toThrow("timeout");
		expect(await run("second")).toBe("sess-2");
		expect(createdCommands).toHaveLength(2);
		expect(createdCommands[0]).not.toBe(createdCommands[1]);
		expect(promptCommands[0]).not.toBe(promptCommands[1]);
	});
});
