import { expect, test } from "bun:test";
import { setupStep } from "./setupStep";

const now = 60 * 60_000;
const pending = { data: undefined, errorUpdateCount: 0 };
const failed = { data: undefined, errorUpdateCount: 1 };
const read = <T>(data: T) => ({ data, errorUpdateCount: 0 });
const github = (
	installations: { id: string; lastSyncedAt: Date | null; createdAt: Date }[],
	repositories: string[],
) => ({
	...read({ installations, repositories }),
	dataUpdatedAt: now,
	isError: false,
});

const synced = {
	id: "a",
	lastSyncedAt: new Date(1_000),
	createdAt: new Date(0),
};
const syncing = {
	id: "b",
	lastSyncedAt: null,
	createdAt: new Date(now - 1_000),
};
const ready = {
	usage: read({ used: 0, limit: 5 }),
	github: github([synced], ["acme/web"]),
	awaited: null,
	syncAllowed: pending,
};
const noInstallation = { ...ready, github: github([], []) };

test("waits for each answer it needs", () => {
	const loading = { kind: "loading" } as const;
	const unread = { ...pending, dataUpdatedAt: 0, isError: false };
	expect(setupStep({ ...ready, usage: pending })).toEqual(loading);
	expect(setupStep({ ...ready, github: unread })).toEqual(loading);
	expect(setupStep(noInstallation)).toEqual(loading);
});

test("names the read that failed, and never offers an install it could not check", () => {
	const unread = { ...failed, dataUpdatedAt: 0, isError: true };
	expect(setupStep({ ...ready, github: unread })).toEqual({
		kind: "failed",
		read: "github",
	});
	expect(setupStep({ ...noInstallation, syncAllowed: failed })).toEqual({
		kind: "failed",
		read: "syncAllowed",
	});
});

test("a list already read stays when a later read fails", () => {
	expect(
		setupStep({ ...ready, github: { ...ready.github, isError: true } }),
	).toEqual({ kind: "pick", repositories: ["acme/web"], sync: "synced" });
});

test("a limit that could not be read holds nothing back; a reached one does", () => {
	const kind = (usage: Parameters<typeof setupStep>[0]["usage"]) =>
		setupStep({ ...ready, usage }).kind;
	expect(kind(failed)).toBe("pick");
	expect(kind(read(null))).toBe("pick");
	expect(kind(read({ used: 9, limit: null }))).toBe("pick");
	expect(setupStep({ ...ready, usage: read({ used: 5, limit: 5 }) })).toEqual({
		kind: "limit",
		used: 5,
		limit: 5,
	});
});

test("without an installation it asks to connect, or says the plan does not allow it", () => {
	for (const inPlan of [true, false]) {
		expect(setupStep({ ...noInstallation, syncAllowed: read(inPlan) })).toEqual(
			{ kind: "connect", inPlan },
		);
	}
});

test("a failed read ends the wait for a sync", () => {
	const waiting = github([syncing], []);
	const step = (read: typeof waiting) => setupStep({ ...ready, github: read });
	expect(step(waiting)).toMatchObject({ kind: "pick", sync: "loading" });
	expect(step({ ...waiting, isError: true })).toMatchObject({
		kind: "pick",
		sync: "failed",
	});
});
