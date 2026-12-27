import { expect, test } from "bun:test";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { stub } from "../../../../../test/stub";
import * as analytics from "../../../../lib/analytics";
import { assertMovesEnabled } from "./assertMovesEnabled";

stub(analytics.posthog, {
	isFeatureEnabled: async (flag: string) =>
		flag === FEATURE_FLAGS.CHAT_HISTORY_SYNC,
});

test("a person in chat-history-sync alone cannot begin a move", async () => {
	await expect(
		assertMovesEnabled({ id: "user-1", email: "a@example.com" }),
	).rejects.toMatchObject({ code: "FORBIDDEN" });
});
