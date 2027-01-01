import { expect, test } from "bun:test";
import { sandboxRelativePath, workspaceMediaSource } from "./workspace-source";

test("a source inside the worktree becomes relative to it", () => {
	const root = "/Users/k/my repo";
	for (const source of [
		`${root}/out/a.png`,
		`file://${root}/out/a.png`,
		"file:///Users/k/my%20repo/out/a.png",
	]) {
		expect(workspaceMediaSource(source, root)).toBe("out/a.png");
		expect(workspaceMediaSource(source, `${root}/`)).toBe("out/a.png");
	}
	expect(workspaceMediaSource("out/a.png", root)).toBe("out/a.png");
});

test("a source outside the worktree keeps its absolute path", () => {
	expect(workspaceMediaSource("/repo-2/a.png", "/repo")).toBe("/repo-2/a.png");
	expect(workspaceMediaSource("/repo/a.png")).toBe("/repo/a.png");
});

test("reads only sandbox paths below the workspace", () => {
	expect(sandboxRelativePath("sandbox:/workspace/out/a.md")).toBe("out/a.md");
	expect(sandboxRelativePath("sandbox:///workspace/a.md")).toBe("a.md");
	expect(sandboxRelativePath("sandbox:/etc/passwd")).toBeNull();
	expect(sandboxRelativePath("out/a.md")).toBeNull();
});
