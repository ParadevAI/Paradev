import { expect, test } from "bun:test";
import { usePendingPromptsStore } from "../../../stores/pendingPromptsStore";
import { launchStage, takeQueuedText } from "./pendingLaunch";

const launch = {
	sessionId: "chat",
	terminalId: "agent-terminal",
	prompt: "hi",
};
const stage = (rows: string[], hostAnswered = true, failed = false) =>
	launchStage({
		launch,
		rows: rows.map((terminalId) => ({ terminalId })),
		failed,
		hostAnswered,
	});

test("the backstop can only start once the host answers", () => {
	expect(stage([], false)).toBe("starting");
	expect(stage(["setup-terminal"], true)).toBe("answered");
});

test("the chat's row ends the launch as a chat; the agent terminal or a failure ends it without one", () => {
	expect(stage(["agent-terminal", "chat"])).toBe("chat");
	expect(stage(["agent-terminal"])).toBe("ended");
	expect(stage([], false, true)).toBe("ended");
});

test("follow-ups queued for a chat that never came come back as text and leave the queue", () => {
	const { queue } = usePendingPromptsStore.getState();
	queue("chat", [{ type: "text", text: "first" }]);
	queue("chat", [{ type: "text", text: "second" }]);

	expect(takeQueuedText("chat")).toBe("first\n\nsecond");
	expect(usePendingPromptsStore.getState().bySession.chat).toBeUndefined();
});
