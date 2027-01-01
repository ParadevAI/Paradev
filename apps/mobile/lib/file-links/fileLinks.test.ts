import { describe, expect, test } from "bun:test";
import {
	fileReferenceFromUrl,
	INLINE_CODE_FILE_PATH,
	withWebAddress,
	workspaceImageSource,
} from "./fileLinks";

describe("fileReferenceFromUrl", () => {
	test.each([
		["src/app.ts", { path: "src/app.ts" }],
		["app.ts:12", { path: "app.ts", line: 12 }],
		["src/app.ts:12:3", { path: "src/app.ts", line: 12 }],
		["src/app.ts:12-20", { path: "src/app.ts", line: 12 }],
		["/workspace/src/app.ts#L7-L9", { path: "/workspace/src/app.ts", line: 7 }],
		["file:///tmp/a%20b.md", { path: "/tmp/a b.md" }],
		["sandbox:/workspace/out/a.md", { path: "out/a.md" }],
		["docs/guide.md#setup", { path: "docs/guide.md" }],
	])("%s", (url, reference) => {
		expect(fileReferenceFromUrl(url)).toEqual(reference);
	});

	test.each([
		"",
		"#setup",
		"https://example.com/a.ts",
		"mailto:a@example.com",
		"superset://v2-workspace/ws-1",
		"file://server/share/a.md",
		"sandbox:/workspace/../etc/passwd",
		"sandbox:/etc/passwd",
	])("refuses %p", (url) => {
		expect(fileReferenceFromUrl(url)).toBeNull();
	});
});

describe("INLINE_CODE_FILE_PATH", () => {
	const names = (text: string) =>
		new RegExp(`^(?:${INLINE_CODE_FILE_PATH.source})$`).test(text);

	test.each([
		"workspace.ts",
		"workspace.test.ts:42",
		"src/app/(home)/[id]/page.tsx#L10-L12",
		"/workspace/apps/mobile/app.config.ts",
		"../notes/todo.unknownext",
		"docker/Dockerfile",
	])("links %p", (text) => {
		expect(names(text)).toBe(true);
	});

	test.each([
		"process.env",
		"Array.map",
		"deletedAt",
		"bun run test",
		"cat src/app.ts",
		"origin/main",
		"https://example.com/a.html",
		"@superset/shared",
	])("leaves %p as code", (text) => {
		expect(names(text)).toBe(false);
	});
});

describe("withWebAddress", () => {
	const onHost = (resolvedPath?: string) => async () =>
		resolvedPath ? { resolvedPath, isDirectory: false } : null;

	test.each([
		["example.com/x", "https://example.com/x"],
		["docs.expo.dev/guides?q=a#b", "https://docs.expo.dev/guides?q=a#b"],
		["src/app.ts", "src/app.ts"],
		["README.md", "README.md"],
		["notes.ai:12:4", "notes.ai:12:4"],
		["https://example.com/x", "https://example.com/x"],
	])("%s opens %s", async (url, opened) => {
		expect(await withWebAddress(url, onHost())).toBe(opened);
	});

	test("a file of that whole name wins, not one that only shares its last part", async () => {
		expect(await withWebAddress("main.cc", onHost("/repo/src/main.cc"))).toBe(
			"main.cc",
		);
		expect(
			await withWebAddress(
				"example.com/index.html",
				onHost("/repo/index.html"),
			),
		).toBe("https://example.com/index.html");
	});

	test("a host that cannot say, or takes too long, leaves the web address", async () => {
		const failing = async () => {
			throw new Error("offline");
		};
		const web = "https://example.com/";
		expect(await withWebAddress("example.com", failing)).toBe(web);
		expect(await withWebAddress("example.com", null)).toBe(web);
		expect(
			await withWebAddress("example.com", () => new Promise(() => {}), 1),
		).toBe(web);
	});
});

describe("workspaceImageSource", () => {
	test("reads relative, absolute, file and sandbox paths inside the worktree", () => {
		const root = "/Users/k/my repo";
		expect(workspaceImageSource("./out/a%20b.png", root)).toBe(
			"./out/a%20b.png",
		);
		expect(workspaceImageSource(`${root}/out/a.png`, root)).toBe("out/a.png");
		expect(
			workspaceImageSource("file:///Users/k/my%20repo/out/a.png", root),
		).toBe("out/a.png");
		expect(workspaceImageSource("sandbox:/workspace/a.png", null)).toBe(
			"a.png",
		);
	});

	test("refuses files outside the worktree and files that are not images", () => {
		expect(workspaceImageSource("/tmp/a.png", "/workspace")).toBeNull();
		expect(workspaceImageSource("../a.png", "/workspace")).toBeNull();
		expect(workspaceImageSource("notes.md", "/workspace")).toBeNull();
	});
});
