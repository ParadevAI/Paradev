import { expect, test } from "bun:test";
import { countExpiredArchives } from "./countExpiredArchives";

const HOUR_MS = 60 * 60 * 1000;
const now = 100 * HOUR_MS;

test("counts the archives older than the new retention, and no live workspace", () => {
	const workspaces = [
		{ id: "old", archivedAt: now - 5 * HOUR_MS, archiveReason: "user" },
		{ id: "fresh", archivedAt: now - 0.5 * HOUR_MS, archiveReason: "user" },
		{ id: "live", archivedAt: null, archiveReason: null },
	] as const;
	expect(countExpiredArchives([...workspaces], { now, hours: 24 })).toBe(0);
	expect(countExpiredArchives([...workspaces], { now, hours: 1 })).toBe(1);
	expect(countExpiredArchives([...workspaces], { now, hours: 0 })).toBe(2);
});
