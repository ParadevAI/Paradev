import { expect, test } from "bun:test";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { isChatHistorySyncEnabled } from "./isChatHistorySyncEnabled";

const inFlags =
	(...on: string[]) =>
	async (flag: string) =>
		on.includes(flag);

test("chats sync for anyone in chat-history-sync or workspace-moves, and for no one else", async () => {
	expect(
		await isChatHistorySyncEnabled(inFlags(FEATURE_FLAGS.CHAT_HISTORY_SYNC)),
	).toBe(true);
	expect(
		await isChatHistorySyncEnabled(inFlags(FEATURE_FLAGS.WORKSPACE_MOVES)),
	).toBe(true);
	expect(await isChatHistorySyncEnabled(inFlags())).toBe(false);
});
