import { expect, test } from "bun:test";
import type { FileHost } from "../../../../../utils/workspaceFileHost";
import { readWorkspaceFile } from "./readWorkspaceFile";

const read =
	(content: string, exceededLimit = false) =>
	async () => ({
		content,
		exceededLimit,
	});

const host = (overrides: Partial<FileHost> = {}): FileHost => ({
	stat: async (path) => ({
		resolvedPath: `/repo/${path}`,
		isDirectory: false,
	}),
	resolveFile: async () => null,
	readText: read("hello"),
	readBase64: read("aGVsbG8="),
	...overrides,
});
const open = (reference: string, overrides?: Partial<FileHost>) =>
	readWorkspaceFile(reference, host(overrides));

test("reads a file by the path the agent wrote", async () => {
	expect(await open("src/app.ts")).toEqual({
		kind: "text",
		path: "/repo/src/app.ts",
		contents: "hello",
	});
});

test("finds a shortened path, and says when there is no such file", async () => {
	const stat = async () => null;
	expect(
		await open("app.ts", {
			stat,
			resolveFile: async () => ({ resolvedPath: "/repo/src/app.ts" }),
		}),
	).toMatchObject({ kind: "text", path: "/repo/src/app.ts" });
	expect(await open("app.ts", { stat })).toEqual({ kind: "missing" });
	expect(
		await open("app.ts", {
			stat,
			resolveFile: () => Promise.reject(new Error("old host")),
		}),
	).toEqual({ kind: "missing" });
});

test("tells apart what the code view cannot draw", async () => {
	expect(
		await open("src", {
			stat: async () => ({ resolvedPath: "/repo/src", isDirectory: true }),
		}),
	).toEqual({ kind: "folder", path: "/repo/src" });
	expect(await open("shot.PNG")).toMatchObject({ kind: "image" });
	expect(await open("app.bin", { readText: read("a\0b", true) })).toMatchObject(
		{ kind: "binary" },
	);
	expect(await open("bun.lock", { readText: read("a", true) })).toMatchObject({
		kind: "too-large",
	});
});
