import { expect, test } from "bun:test";
import { countExpiredArchives } from "./countExpiredArchives";

const HOUR_MS = 60 * 60 * 1000;
const now = 100 * HOUR_MS;

test("counts the archives older than the new retention, and no live workspace", () => {
	const workspaces = [
		{
			createdByUserId: "me",
			id: "old",
			archivedAt: now - 5 * HOUR_MS,
			archiveReason: "user",
		},
		{
			createdByUserId: "me",
			id: "fresh",
			archivedAt: now - 0.5 * HOUR_MS,
			archiveReason: "user",
		},
		{
			createdByUserId: "me",
			id: "live",
			archivedAt: null,
			archiveReason: null,
		},
		{
			id: "other",
			createdByUserId: "someone",
			archivedAt: 1,
			archiveReason: "user",
		},
		{
			id: "unknown",
			createdByUserId: null,
			archivedAt: 1,
			archiveReason: "user",
		},
	] as const;
	expect(
		countExpiredArchives([...workspaces], { userId: "me", now, hours: 24 }),
	).toBe(0);
	expect(
		countExpiredArchives([...workspaces], { userId: "me", now, hours: 1 }),
	).toBe(1);
	expect(
		countExpiredArchives([...workspaces], { userId: "me", now, hours: 0 }),
	).toBe(2);
});
