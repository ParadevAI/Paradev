import { expect, test } from "bun:test";
import { usePendingCloudCreatesStore } from "@/hooks/useCloudWorkspaces/stores/pendingCloudCreatesStore";
import { usePendingPromptsStore } from "../../../stores/pendingPromptsStore";
import { dropLaunch, launchStage } from "./pendingLaunch";

const launch = {
	sessionId: "chat",
	terminalId: "agent-terminal",
	prompt: "hi",
};
const stage = (rows: string[], flags = {}) =>
	launchStage({
		launch,
		rows: rows.map((terminalId) => ({ terminalId })),
		failed: false,
		unreachable: false,
		hostAnswered: true,
		...flags,
	});
const queueFollowUps = () => {
	usePendingCloudCreatesStore.getState().put("ws", { launch });
	usePendingPromptsStore
		.getState()
		.queue("chat", [{ type: "text", text: "a" }]);
	usePendingPromptsStore
		.getState()
		.queue("chat", [{ type: "text", text: "b" }]);
};

test("the backstop can only start once the host answers", () => {
	expect(stage([], { hostAnswered: false })).toBe("starting");
	expect(stage(["setup-terminal"])).toBe("answered");
});

test("the chat's row ends the launch as a chat; the agent terminal or a failure ends it without one", () => {
	expect(stage(["agent-terminal", "chat"])).toBe("chat");
	expect(stage(["agent-terminal"])).toBe("ended");
	expect(stage([], { failed: true })).toBe("ended");
});

test("an unreachable box takes over from the placeholder without ending the launch", () => {
	expect(stage([], { hostAnswered: false, unreachable: true })).toBe(
		"unreachable",
	);
});

test("follow-ups queued for a chat that never came come back as text", () => {
	queueFollowUps();
	expect(dropLaunch("ws")).toBe("a\n\nb");
});

test("a rejected create clears its launch and the follow-ups queued for it", () => {
	queueFollowUps();
	dropLaunch("ws");
	expect(usePendingCloudCreatesStore.getState().byId.ws).toBeUndefined();
	expect(usePendingPromptsStore.getState().bySession.chat).toBeUndefined();
});
