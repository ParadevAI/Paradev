import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileStateStore } from "./publisher-state";

const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

function tempPath(): string {
	const dir = mkdtempSync(join(tmpdir(), "publisher-state-"));
	dirs.push(dir);
	return join(dir, "nested", "state.json");
}

test("saves and loads the publisher state", async () => {
	const store = fileStateStore(tempPath());
	expect(await store.load()).toBeNull();
	const state = { lastPublishedAt: 5, lastHash: "abc", optedInAt: 1 };
	await store.save(state);
	expect(await store.load()).toEqual(state);
});

test("treats a damaged file as no state", async () => {
	const path = tempPath();
	const store = fileStateStore(path);
	await store.save({ lastPublishedAt: 1, lastHash: null, optedInAt: null });
	writeFileSync(path, "{not json");
	expect(await store.load()).toBeNull();
});
