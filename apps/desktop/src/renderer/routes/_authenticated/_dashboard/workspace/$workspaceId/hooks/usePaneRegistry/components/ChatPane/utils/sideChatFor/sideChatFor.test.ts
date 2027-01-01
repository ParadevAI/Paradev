import { expect, test } from "bun:test";
import { sideChatFor } from "./sideChatFor";

test("a side chat that changes agent starts in that agent's ask-only mode", () => {
	const sideChat = { modeId: "plan", title: "Fix the build" };
	expect(sideChatFor("codex", sideChat)).toEqual({
		modeId: "read-only",
		title: "Fix the build",
	});
	expect(sideChatFor("claude", sideChat).modeId).toBe("plan");
	expect(sideChatFor("opencode", sideChat).modeId).toBe("plan");
});
