import { expect, test } from "bun:test";
import { locateChatLink } from "../../../ChatPane/hooks/useOpenChatLink/utils/locateChatLink";
import {
	sandboxWorkspaceSource,
	workspaceFileReference,
} from "./workspaceSource";

test("a missing explicit workspace file cannot fall back to a website", async () => {
	const missing = { stat: async () => null, resolveFile: async () => null };
	for (const source of [
		sandboxWorkspaceSource("sandbox:/workspace/demo.mov"),
		workspaceFileReference("example.com/private.png"),
	]) {
		if (!source) throw new Error("Expected a workspace source");
		expect(await locateChatLink(source, source, missing)).toBeNull();
	}
});
