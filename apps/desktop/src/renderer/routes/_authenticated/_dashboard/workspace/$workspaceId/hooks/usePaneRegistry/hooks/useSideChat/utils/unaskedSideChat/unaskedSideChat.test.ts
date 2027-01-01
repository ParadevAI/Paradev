import { describe, expect, it } from "bun:test";
import type { SessionOutline } from "@superset/chat/core";
import type { Pane } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../../../../../types";
import { copyMark, unaskedSideChat } from "./unaskedSideChat";

function outline(
	prompts: number,
	session: Partial<NonNullable<SessionOutline["session"]>> = {},
): SessionOutline {
	const ids = Array.from({ length: prompts }, (_, index) => `p${index}`);
	return {
		session: { status: "idle", harness: "claude-acp", ...session },
		turns: ids.map((id) => ({
			id: `t-${id}`,
			status: "completed",
			startedAtMs: 1,
		})),
		items: ids.map((id) => ({
			turnId: `t-${id}`,
			item: {
				id,
				kind: "user_message",
				startedAtMs: 1,
				content: [{ type: "text", text: id }],
			},
		})),
		cursor: null,
	};
}

const mark = copyMark(outline(2)) as string;
const sideOutline = (prompts: number) =>
	outline(prompts, { sideChat: { modeId: "plan", copiedPrompts: 2 } });

function pane(
	id: string,
	at: number,
	data: Partial<ChatPaneData> = {},
): Pane<PaneViewerData> {
	return {
		id,
		kind: "chat-v3",
		data: {
			terminalId: id,
			sessionId: id,
			chatModeId: "plan",
			sideChat: { modeId: "plan" },
			copiedFrom: { sessionId: "main", at, mark },
			...data,
		},
	} as Pane<PaneViewerData>;
}

const find = (
	panes: Pane<PaneViewerData>[],
	prompts: Record<string, number> = {},
	current = mark,
) =>
	unaskedSideChat(panes, { sessionId: "main", mark: current }, async (id) =>
		sideOutline(prompts[id] ?? 2),
	).then((found) => found?.id ?? null);

describe("unaskedSideChat", () => {
	it("finds the newest side chat without a question, wherever its tab is", async () => {
		expect(await find([pane("new", 2), pane("old", 1)])).toBe("new");
	});

	it("finds none when the newest one has a question", async () => {
		expect(await find([pane("new", 2), pane("old", 1)], { new: 3 })).toBeNull();
	});

	it("finds none when the main chat moved on", async () => {
		const later = copyMark(outline(3)) as string;
		expect(await find([pane("a", 1)], {}, later)).toBeNull();
	});

	it("finds none that waits to send, left its start mode, or copied another chat", async () => {
		expect(await find([pane("a", 1, { pendingPrompt: "hi" })])).toBeNull();
		expect(
			await find([
				pane("a", 1, { queuedPrompts: [[{ type: "text", text: "hi" }]] }),
			]),
		).toBeNull();
		expect(await find([pane("a", 1, { chatModeId: "default" })])).toBeNull();
		expect(
			await find([
				pane("a", 1, { copiedFrom: { sessionId: "other", at: 1, mark } }),
			]),
		).toBeNull();
	});

	it("gives a working chat no mark", () => {
		expect(copyMark(outline(2, { status: "running" }))).toBeNull();
	});
});
