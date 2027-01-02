import { beforeEach, expect, test } from "bun:test";
import { usePendingCloudCreatesStore } from "@/hooks/useCloudWorkspaces/stores/pendingCloudCreatesStore";
import { usePendingPromptsStore } from "../../../stores/pendingPromptsStore";
import { dropLaunch, launchStage } from "./pendingLaunch";

beforeEach(() => {
	usePendingCloudCreatesStore.setState(
		usePendingCloudCreatesStore.getInitialState(),
		true,
	);
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	);
});

const followUp = (text: string) => ({
	commandId: text,
	workspaceId: "ws",
	content: [{ type: "text" as const, text }],
});

const launch = {
	sessionId: "chat",
	terminalId: "agent-terminal",
	prompt: "hi",
	startedAt: 0,
};
const stage = (rows: string[], flags = {}) =>
	launchStage({
		launch,
		rows: rows.map((terminalId) => ({ terminalId })),
		cloudStatus: "provisioning",
		unreachable: false,
		picked: "chat",
		...flags,
	});

test("the chat's row ends the launch as a chat; the agent terminal or a failure ends it without one", () => {
	expect(stage(["setup-terminal"])).toBe("starting");
	expect(stage(["agent-terminal", "chat"])).toBe("chat");
	expect(stage(["agent-terminal"])).toBe("ended");
	expect(stage([], { cloudStatus: "failed" })).toBe("ended");
});

test("an unreachable box takes over from the placeholder without ending the launch", () => {
	expect(stage([], { unreachable: true })).toBe("unreachable");
});

test("picking another session ends the launch", () => {
	expect(stage([], { picked: null })).toBe("starting");
	expect(stage([], { picked: "other" })).toBe("ended");
});

test("a cloud row that is gone ends the launch, one not yet known does not", () => {
	expect(stage([], { cloudStatus: null })).toBe("ended");
	expect(stage([], { cloudStatus: undefined })).toBe("starting");
});

test("dropping a launch clears it and returns its follow-ups as text", () => {
	usePendingCloudCreatesStore.getState().put("ws", { launch });
	const prompts = usePendingPromptsStore.getState();
	prompts.queue("chat", followUp("a"));
	prompts.queue("chat", followUp("b"));
	expect(dropLaunch("ws")).toBe("a\n\nb");
	expect(usePendingCloudCreatesStore.getState().byId.ws).toBeUndefined();
	expect(usePendingPromptsStore.getState().bySession.chat).toBeUndefined();
});

test("only a lost chat returns the first prompt; a shown chat keeps its follow-ups queued", () => {
	const drop = (end: "chat" | "lost" | "ended") => {
		usePendingCloudCreatesStore.getState().put("ws", { launch });
		usePendingPromptsStore.getState().queue("chat", followUp("a"));
		return dropLaunch("ws", end);
	};
	expect(drop("lost")).toBe("hi\n\na");
	expect(drop("ended")).toBe("a");
	expect(drop("chat")).toBe("");
	expect(usePendingPromptsStore.getState().bySession.chat).toHaveLength(1);
});
