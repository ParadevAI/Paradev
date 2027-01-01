import { expect, test } from "bun:test";
import { newChatPaneData } from "./newChatPaneData";

test("a chat opened with /clear in a side chat is a side chat, and in a normal chat is not", () => {
	const sideChat = { modeId: "plan", title: "Fix the build" };
	const from = (source: typeof sideChat | undefined) =>
		newChatPaneData({ agentId: "claude", label: "Claude", sideChat: source });
	expect(from(sideChat)).toMatchObject({ sessionId: null, sideChat });
	expect(from(undefined)).not.toHaveProperty("sideChat");
});
