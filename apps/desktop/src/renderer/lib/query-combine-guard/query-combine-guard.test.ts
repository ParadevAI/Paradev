import { describe, expect, test } from "bun:test";
import { findTrackedCombines } from "./query-combine-guard";

const REPO_ROOT = Bun.fileURLToPath(
	new URL("../../../../../../", import.meta.url),
);

describe("findTrackedCombines", () => {
	test("flags a combine without notifyOnChangeProps", () => {
		const text = `const a = useQueries({ queries: ids.map((id) => ({ queryKey: [id] })), combine: pick });`;
		expect(findTrackedCombines([{ path: "a.ts", text }])).toEqual(["a.ts:1"]);
	});

	test("passes a combine with notifyOnChangeProps, an allowed call, and no combine", () => {
		const sources = [
			{
				path: "b.ts",
				text: `useQueries({ queries: ids.map((id) => ({ queryKey: [id], notifyOnChangeProps: ["data"] })), combine: pick });`,
			},
			{
				path: "c.ts",
				text: `// query-combine-guard-allow: few queries\nuseQueries({ queries, combine: pick });`,
			},
			{ path: "d.ts", text: `useQueries({ queries });` },
		];
		expect(findTrackedCombines(sources)).toEqual([]);
	});

	test("no renderer useQueries combine tracks its reads", async () => {
		const paths = [
			...new Bun.Glob("apps/desktop/src/renderer/**/*.{ts,tsx}").scanSync({
				cwd: REPO_ROOT,
			}),
		].filter(
			(path) =>
				!path.includes(".test.") && !path.includes("query-combine-guard"),
		);
		const sources = await Promise.all(
			paths.map(async (path) => ({
				path,
				text: await Bun.file(`${REPO_ROOT}${path}`).text(),
			})),
		);
		expect(findTrackedCombines(sources)).toEqual([]);
	});
});
