import { expect, test } from "bun:test";
import { setupStep } from "./setupStep";

const now = 60 * 60_000;
const pending = { data: undefined, errorUpdateCount: 0 };
const failed = { data: undefined, errorUpdateCount: 1 };
const read = <T>(data: T) => ({ data, errorUpdateCount: 0 });
const github = (
	installations: { lastSyncedAt: Date | null; createdAt: Date }[],
	repositories: string[],
) => ({ ...read({ installations, repositories }), dataUpdatedAt: now });

const synced = { lastSyncedAt: new Date(1_000), createdAt: new Date(0) };
const syncing = { lastSyncedAt: null, createdAt: new Date(now - 1_000) };
const syncFailed = { lastSyncedAt: null, createdAt: new Date(0) };
const ready = {
	usage: read({ used: 0, limit: 5 }),
	github: github([synced], ["acme/web"]),
	syncAllowed: pending,
};
const noInstallation = { ...ready, github: github([], []) };

test("waits for each answer it needs", () => {
	const loading = { kind: "loading" } as const;
	const unread = { ...pending, dataUpdatedAt: 0 };
	expect(setupStep({ ...ready, usage: pending })).toEqual(loading);
	expect(setupStep({ ...ready, github: unread })).toEqual(loading);
	expect(setupStep(noInstallation)).toEqual(loading);
});

test("names the read that failed, and never offers an install it could not check", () => {
	const unread = { ...failed, dataUpdatedAt: 0 };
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
		setupStep({ ...ready, github: { ...ready.github, errorUpdateCount: 1 } }),
	).toMatchObject({ kind: "pick", repositories: ["acme/web"] });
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

test("an empty list is still loading only while a first sync runs", () => {
	const isFirstSync = (...on: Parameters<typeof github>) => {
		const step = setupStep({ ...ready, github: github(...on) });
		return step.kind === "pick" && step.isFirstSync;
	};
	expect(isFirstSync([syncing], [])).toBe(true);
	expect(isFirstSync([syncing], ["acme/web"])).toBe(false);
	expect(isFirstSync([synced], [])).toBe(false);
	expect(isFirstSync([syncFailed], [])).toBe(false);
});
