import { expect, test } from "bun:test";
import { countExpiredArchives } from "./countExpiredArchives";

const HOUR_MS = 60 * 60 * 1000;
const now = 100 * HOUR_MS;
const archive = (id: string, hoursAgo: number, hostId = "this-mac") => ({
	id,
	hostId,
	archivedAt: now - hoursAgo * HOUR_MS,
	archiveReason: "user" as const,
});

test("counts this device's archives older than the new retention", () => {
	const archives = [
		archive("old", 5),
		archive("fresh", 0.5),
		archive("other-device", 5, "mac-studio"),
	];
	const scope = { machineId: "this-mac", now };
	expect(countExpiredArchives(archives, { ...scope, hours: 24 })).toBe(0);
	expect(countExpiredArchives(archives, { ...scope, hours: 1 })).toBe(1);
	expect(countExpiredArchives(archives, { ...scope, hours: 0 })).toBe(2);
});
