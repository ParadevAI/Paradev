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

test("sandbox references distinguish literal filename delimiters from line anchors", () => {
	for (const name of [
		"a?b.ts",
		"a#b.ts",
		"a?b.ts:12",
		"x?/../../private",
		"a#part#L3",
	]) {
		expect(sandboxWorkspaceSource(`sandbox:/workspace/${name}`)).toBeNull();
	}
	for (const name of ["a%3Fb.ts", "a%23b.ts", "a.ts#L12", "a.ts#L3C2-L7C5"]) {
		expect(sandboxWorkspaceSource(`sandbox:/workspace/${name}`)).toBe(name);
	}
});

test("file schemes keep their path and use the file opener's spelling", () => {
	expect(sandboxWorkspaceSource("FILE:///workspace/My%20Demo.mp4")).toBe(
		"file:///workspace/My%20Demo.mp4",
	);
});
