import { expect, test } from "bun:test";
import {
	chatEventsInputSchema,
	newestChatOfWorkspaceInputSchema,
} from "./schema";

test("input from released clients asks for full tool call bodies", () => {
	const id = "4b1c2f0e-6c0e-4a52-9a55-0a4f0f3c2d11";
	expect(
		newestChatOfWorkspaceInputSchema.parse({ workspaceId: id, limit: 200 }),
	).toEqual({ workspaceId: id, limit: 200, outline: false });
	expect(
		chatEventsInputSchema.parse({ chatSessionId: id, latest: true }),
	).toEqual({
		chatSessionId: id,
		latest: true,
		afterSeq: 0,
		limit: 500,
		outline: false,
	});
});
