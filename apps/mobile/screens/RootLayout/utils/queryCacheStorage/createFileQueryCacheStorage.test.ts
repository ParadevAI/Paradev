import { describe, expect, test } from "bun:test";
import { memoryCacheFiles } from "@/lib/testing/memoryCacheFiles";
import { createFileQueryCacheStorage } from "./createFileQueryCacheStorage";

function legacyRow() {
	const removed: string[] = [];
	return {
		removed,
		getItem: async (): Promise<string | null> => {
			throw new Error("Row too big to fit into CursorWindow");
		},
		removeItem: async (key: string) => {
			removed.push(key);
		},
	};
}

describe("createFileQueryCacheStorage", () => {
	test("round-trips a cache larger than one SQLite CursorWindow", async () => {
		const { files, paths } = memoryCacheFiles();
		const storage = createFileQueryCacheStorage({
			files,
			legacy: legacyRow(),
		});
		const big = "x".repeat(3 * 1024 * 1024);

		await storage.setItem("superset-rq-cache", big);

		expect(await storage.getItem("superset-rq-cache")).toBe(big);
		expect(paths()).toEqual(["query-cache/superset-rq-cache.json"]);
	});

	test("removes the old AsyncStorage row once without reading it", async () => {
		const legacy = legacyRow();
		const storage = createFileQueryCacheStorage({
			files: memoryCacheFiles().files,
			legacy,
		});

		expect(await storage.getItem("superset-rq-cache")).toBeNull();
		await storage.setItem("superset-rq-cache", "{}");

		expect(legacy.removed).toEqual(["superset-rq-cache"]);
	});

	test("a failed legacy removal does not block the cache", async () => {
		const storage = createFileQueryCacheStorage({
			files: memoryCacheFiles().files,
			legacy: {
				removeItem: async () => {
					throw new Error("database is locked");
				},
			},
		});

		await storage.setItem("k", "v");
		expect(await storage.getItem("k")).toBe("v");
	});

	test("removeItem deletes the file", async () => {
		const { files } = memoryCacheFiles();
		const storage = createFileQueryCacheStorage({
			files,
			legacy: legacyRow(),
		});

		await storage.setItem("k", "v");
		await storage.removeItem("k");

		expect(await storage.getItem("k")).toBeNull();
	});
});
