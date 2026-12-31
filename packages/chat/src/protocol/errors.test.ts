import { expect, test } from "bun:test";
import {
	agentNotFoundMessage,
	isAgentNotFound,
	isPromptNotQueued,
	notRunningSessionId,
	promptNotQueuedMessage,
	sessionNotRunningMessage,
} from "./errors";

test("reads the chat back from the host's not-running refusal", () => {
	expect(notRunningSessionId(sessionNotRunningMessage("chat-1"))).toBe(
		"chat-1",
	);
});

test("ignores other errors", () => {
	expect(notRunningSessionId(null)).toBeNull();
	expect(notRunningSessionId("Failed to fetch")).toBeNull();
	expect(notRunningSessionId("prompt abc is not queued")).toBeNull();
});

test("recognises a prompt that already left the queue", () => {
	expect(isPromptNotQueued(promptNotQueuedMessage("prompt-1"))).toBe(true);
	expect(isPromptNotQueued(sessionNotRunningMessage("chat-1"))).toBe(false);
	expect(isPromptNotQueued(undefined)).toBe(false);
});

test("recognises an agent that is not installed, and not one that is too old", () => {
	expect(
		isAgentNotFound(`${agentNotFoundMessage("codex")} Install codex 0.160.0`),
	).toBe(true);
	expect(
		isAgentNotFound(
			"codex 0.160.0 or newer is needed for chat, and 0.1.0 is installed.",
		),
	).toBe(false);
	expect(isAgentNotFound(null)).toBe(false);
});
