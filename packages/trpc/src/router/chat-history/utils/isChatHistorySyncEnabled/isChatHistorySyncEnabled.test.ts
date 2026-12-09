import { expect, test } from "bun:test";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { stub } from "../../../../../test/stub";
import * as analytics from "../../../../lib/analytics";
import { isPersonInFlag } from "../../../chat-move/utils/assertMovesEnabled";
import { isChatHistorySyncEnabled } from "./isChatHistorySyncEnabled";

stub(analytics.posthog, { isFeatureEnabled: async () => undefined });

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

test("chats do not sync when PostHog cannot answer for either flag", async () => {
	expect(
		await isChatHistorySyncEnabled((flag) =>
			isPersonInFlag(flag, { id: "user-1", email: "a@example.com" }),
		),
	).toBe(false);
});
