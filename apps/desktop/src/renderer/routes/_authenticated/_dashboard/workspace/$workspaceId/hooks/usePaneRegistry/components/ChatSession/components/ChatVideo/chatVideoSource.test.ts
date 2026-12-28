import { expect, test } from "bun:test";
import { chatVideoSource } from "./chatVideoSource";

const workspace = { workspaceId: "cloud", worktreePath: "/workspace" };

test("resolves a playable video in the active worktree", () => {
	for (const source of [
		"plans/my%20demo.mp4",
		"./plans/my%20demo.mp4",
		"/workspace/plans/my%20demo.mp4",
		"file:///workspace/plans/my%20demo.mp4",
		"file://localhost/workspace/plans/my%20demo.mp4",
	]) {
		expect(chatVideoSource(source, workspace)?.path).toBe("plans/my demo.mp4");
	}
});

test("only offers inline playback for workspace video paths", () => {
	for (const source of [
		"https://host/demo.mp4",
		"/workspace-other/demo.mp4",
		"/workspace/../demo.mp4",
		"plans/%2e%2e/demo.mp4",
		"file:///tmp/demo.mp4",
		"file://other/workspace/demo.mp4",
		"file:///workspace/%2e%2e/demo.mp4",
		"file:///tmp/../workspace/demo.mp4",
		"demo.svg",
		"demo.avi",
	]) {
		expect(chatVideoSource(source, workspace)).toBeNull();
	}
	expect(chatVideoSource("demo.mp4", {})).toBeNull();
});

test("excessive paths do not start a metadata lookup for every ancestor", () => {
	expect(chatVideoSource(`${"a/".repeat(5000)}clip.mp4`, workspace)).toBeNull();
	expect(chatVideoSource(`${"b".repeat(4096)}.mp4`, workspace)).toBeNull();
});
