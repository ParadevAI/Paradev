import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import type { ListedSandbox } from "../../lib/sandbox";
import * as meter from "./meter";
import * as reap from "./reap";
import {
	LEFTOVER_AGE_MS,
	type RetentionDeps,
	type RetentionItem,
	reapRetentionItem,
	selectCloudWorkspaceRetention,
} from "./retention";
import * as sandboxSleep from "./sandbox-sleep";
import * as teardown from "./teardown";
import {
	retireWorkspace,
	WAIT,
	type WaitingWorkspace,
	type WaitStatus,
	waitOverWhere,
} from "./wait";

const vercelEnv = process.env.VERCEL_ENV;
beforeAll(() => {
	process.env.VERCEL_ENV = "production";
});
afterAll(() => {
	process.env.VERCEL_ENV = vercelEnv;
});

const NOW = Date.parse("2026-11-23T06:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const DEV = "0b8f3c1e-0000-4000-8000-00000000000a";
const GONE_DEV = "0b8f3c1e-0000-4000-8000-00000000000b";
const CURRENT = { sha: "c".repeat(64), releasedAt: new Date(NOW - DAY) };
const PREVIOUS = { sha: "b".repeat(64), releasedAt: new Date(NOW - 5 * DAY) };
const agentsDrive = (release: { sha: string }, region = "sfo1") =>
	`agent-tools-${region}-${release.sha.slice(0, 12)}`;

const row = (n: number, status: WaitStatus = "asleep"): WaitingWorkspace => ({
	id: `ws_${n}`,
	organizationId: "org_1",
	providerSandboxId: `ws-box${n}`,
	workspaceDrive: null,
	status,
});
const box = (name: string, more: Partial<ListedSandbox> = {}) => ({
	name,
	createdAt: NOW - 60 * DAY,
	drives: [] as string[],
	...more,
});
const drive = (name: string, createdAt = NOW - 60 * DAY) => ({
	name,
	createdAt,
});
const render = (where: Parameters<PgDialect["sqlToQuery"]>[0]) =>
	new PgDialect().sqlToQuery(where);

/** Every listed box is named by a row unless it is in `unnamed`. `done` is what the select published. */
function fakeDeps(more: Partial<RetentionDeps> = {}, unnamed: string[] = []) {
	const done: string[] = [];
	const deleted: string[] = [];
	const lines: string[] = [];
	const deps: RetentionDeps = {
		boxesRunningNow: async () => [],
		listSandboxes: async () => [box("ws-live")],
		listDrives: async () => [],
		findPastWait: async () => [],
		retireWorkspace: async (row) => {
			deleted.push(row.id);
			return true;
		},
		namedDrives: async () => new Set<string>(),
		liveDevs: async (ids) => new Set(ids.filter((id) => id !== GONE_DEV)),
		namedSandboxes: async (names) =>
			new Set(names.filter((name) => !unnamed.includes(name))),
		recentReleases: async () => [CURRENT, PREVIOUS],
		teardownBox: async (name) => {
			deleted.push(name);
			return true;
		},
		deleteDrive: async (name) => {
			deleted.push(name);
			return true;
		},
		publish: async (items) => {
			done.push(...items.map((item) => item.name));
			return 0;
		},
		log: (line) => {
			lines.push(line);
		},
		...more,
	};
	const decisions = () =>
		lines
			.filter((line) => line.startsWith("[cleanup] {"))
			.map((line) => JSON.parse(line.slice(10)));
	return { deps, done, deleted, decisions };
}
const run = (deps: RetentionDeps) =>
	selectCloudWorkspaceRetention({ deps, clock: () => NOW });
const reapItem = (item: RetentionItem, deps: RetentionDeps) =>
	reapRetentionItem(item, { deps, clock: () => NOW });
const counts = async (deps: RetentionDeps) => {
	const result = await run(deps);
	if (!result.counts) throw new Error(JSON.stringify(result));
	return result.counts;
};

const reported: unknown[] = [];
stub(Sentry, {
	captureException: (error: unknown) => {
		reported.push(error);
		return "";
	},
	captureMessage: () => "",
});

describe("the cleanup job", () => {
	test("outside production the select queues nothing and an item deletes nothing", async () => {
		const { deps, done, deleted } = fakeDeps({
			findPastWait: async () => [row(1)],
		});
		process.env.VERCEL_ENV = "preview";
		try {
			expect(await run(deps)).toEqual({ skipped: "not production" });
			expect(
				await reapItem({ rule: "box", name: "ws-old", reason: "" }, deps),
			).toBe("not production");
		} finally {
			process.env.VERCEL_ENV = "production";
		}
		expect([done, deleted]).toEqual([[], []]);
	});

	test("fails closed: a listing that fails, is empty, or lacks a box running now deletes nothing", async () => {
		const listings = [
			async () => {
				throw new Error("page 3 answered 500");
			},
			async () => [],
			async () => [box("ws-other")],
		];
		for (const listSandboxes of listings) {
			const { deps, done } = fakeDeps(
				{
					boxesRunningNow: async () => ["ws-running"],
					listSandboxes,
					findPastWait: async () => [row(1)],
				},
				["ws-other"],
			);
			expect(await run(deps)).toMatchObject({ skipped: "listing incomplete" });
			expect(done).toEqual([]);
		}
	});

	test("the select publishes one item per due workspace and deletes nothing; each item retires its row and logs why", async () => {
		let listed: readonly string[] = [];
		const { deps, done, deleted, decisions } = fakeDeps({
			listSandboxes: async () => [box("ws-box2")],
			findPastWait: async (_now, names) => {
				listed = names;
				return [row(1, "asleep"), row(2, "archived")];
			},
		});
		expect((await counts(deps))["workspaces past their wait"]).toEqual({
			kept: 0,
			published: 2,
		});
		expect(listed).toEqual(["ws-box2"]);
		expect([done, deleted]).toEqual([["ws_1", "ws_2"], []]);
		for (const [n, status] of [
			[1, "asleep"],
			[2, "archived"],
		] as const) {
			await reapItem(
				{
					rule: "workspace",
					name: `ws_${n}`,
					row: row(n, status),
					reason: `${status} for more than ${WAIT[status].ms / DAY} days`,
				},
				deps,
			);
		}
		expect(deleted).toEqual(["ws_1", "ws_2"]);
		expect(decisions().map((d) => d.reason)).toEqual([
			"asleep for more than 30 days",
			"archived for more than 7 days",
		]);
	});

	test("an item that changed since the select is kept: a wake won the row, or a row names the box or drive now", async () => {
		const { deps, deleted, decisions } = fakeDeps({
			retireWorkspace: async () => false,
			teardownBox: async () => false,
			namedDrives: async () => new Set(["drive-ws-1"]),
		});
		const item = { name: "ws_1", reason: "asleep for more than 30 days" };
		expect(
			await reapItem({ ...item, rule: "workspace", row: row(1) }, deps),
		).toBe("kept");
		expect(
			await reapItem(
				{ rule: "drive", name: "drive-ws-1", createdAt: 0, reason: "" },
				deps,
			),
		).toBe("kept");
		expect(
			await reapItem({ rule: "box", name: "ws-box1", reason: "" }, deps),
		).toBe("kept");
		expect(deleted).toEqual([]);
		expect(decisions().map((d) => d.action)).toEqual(["keep", "keep", "keep"]);
	});

	test("a retired workspace whose box or drive was left logs left and reports nothing", async () => {
		reported.length = 0;
		const { deps, decisions } = fakeDeps({
			retireWorkspace: async () => "left",
		});
		expect(
			await reapItem(
				{ rule: "workspace", name: "ws_1", reason: "", row: row(1) },
				deps,
			),
		).toBe("left");
		expect(decisions().map((d) => d.action)).toEqual(["left"]);
		expect(reported).toEqual([]);
	});

	test("a failed item logs failed and is reported once", async () => {
		reported.length = 0;
		const { deps, decisions } = fakeDeps({
			deleteDrive: async () => {
				throw new Error("Vercel answered 500");
			},
		});
		expect(
			await reapItem(
				{
					rule: "drive",
					name: "agent-tools-sfo1-aaaaaaaaaaaa",
					createdAt: 0,
					reason: "",
				},
				deps,
			),
		).toBe("failed");
		expect(decisions().map((d) => d.action)).toEqual(["failed"]);
		expect(reported).toHaveLength(1);
	});

	test("boxes: a box no live row names goes once it is 7 days old, an archived environment's golden included", async () => {
		const young = NOW - LEFTOVER_AGE_MS + DAY;
		const { deps, done } = fakeDeps(
			{
				listSandboxes: async () => [
					box("ws-named"),
					box("ws-orphan"),
					box("env-of-archived-environment"),
					box("ws-young", { createdAt: young }),
				],
			},
			["ws-orphan", "env-of-archived-environment", "ws-young"],
		);
		expect((await counts(deps))["boxes no live row names"]).toEqual({
			kept: 2,
			published: 2,
		});
		expect(done).toEqual(["ws-orphan", "env-of-archived-environment"]);
	});

	test("a Dev's box and Drive stay while it has a row, and go at 7 days old once it lost it; another environment's box goes by age and its Drive stays", async () => {
		const young = NOW - LEFTOVER_AGE_MS + DAY;
		const names = (kind: string) => [
			`dev-${kind}-${DEV}`,
			`dev-${kind}-${GONE_DEV}`,
			`dev-preview1a2b3c4d-${kind}-${GONE_DEV}`,
		];
		const boxes = names("box");
		const drives = names("agent");
		const { deps, done } = fakeDeps(
			{
				listSandboxes: async () => [
					...boxes.map((name) => box(name)),
					box(`dev-box-${GONE_DEV.replace(/b$/, "c")}`, { createdAt: young }),
				],
				listDrives: async () => drives.map((name) => drive(name)),
				liveDevs: async (ids) => new Set(ids.filter((id) => id === DEV)),
			},
			boxes,
		);
		await counts(deps);
		expect(done).toEqual([boxes[1], boxes[2], drives[1]] as string[]);
	});

	test("drives: a workspace drive a row names or a box holds is kept, and an unnamed one goes once it is 7 days old", async () => {
		const { deps, done } = fakeDeps({
			listDrives: async () => [
				{ ...drive("drive-ws-held"), currentSandboxName: "ws-box1" },
				drive("drive-ws-named"),
				drive("drive-ws-young", NOW - DAY),
				drive("drive-ws-orphan"),
			],
			namedDrives: async () => new Set(["drive-ws-named"]),
		});
		expect((await counts(deps)).drives).toEqual({
			kept: 3,
			published: 1,
		});
		expect(done).toEqual(["drive-ws-orphan"]);
	});

	test("drives: a workspace drive a stopped box still mounts is kept, however old; an agents drive is not", async () => {
		const old = `agent-tools-sfo1-${"a".repeat(12)}`;
		const { deps, done } = fakeDeps({
			listSandboxes: async () => [
				box("ws-live"),
				box("ws-stopped", { drives: ["drive-ws-stopped", old] }),
			],
			listDrives: async () => [drive("drive-ws-stopped"), drive(old)],
		});
		expect((await counts(deps)).drives).toEqual({ kept: 1, published: 1 });
		expect(done).toEqual([old]);
	});

	test("drives: a listing that carries no box's mounts queues no drive", async () => {
		const { deps, done } = fakeDeps({
			listSandboxes: async () => [
				{ name: "ws-live", createdAt: NOW - 60 * DAY },
			],
			listDrives: async () => [
				drive("drive-ws-orphan"),
				drive(`agent-tools-sfo1-${"a".repeat(12)}`),
			],
		});
		expect((await counts(deps)).drives).toEqual({ kept: 2, published: 0 });
		expect(done).toEqual([]);
	});

	test("drives: a template drive a build names is kept, and an unnamed one goes once it is 7 days old", async () => {
		const { deps, done } = fakeDeps({
			listDrives: async () => [
				drive("tpl-0000000e-0000000b-iad1"),
				drive("tpl-0000000e-0000000c-iad1", NOW - DAY),
				drive("tpl-0000000e-0000000d-iad1"),
			],
			namedDrives: async () => new Set(["tpl-0000000e-0000000b-iad1"]),
		});
		expect((await counts(deps)).drives).toEqual({ kept: 2, published: 1 });
		expect(done).toEqual(["tpl-0000000e-0000000d-iad1"]);
	});

	test("drives: a drive that is not an agents drive is not this job's, however old", async () => {
		const { deps, done } = fakeDeps({
			listDrives: async () => [drive("drive-workspace-old")],
		});
		expect((await counts(deps)).drives).toEqual({
			kept: 1,
			published: 0,
		});
		expect(done).toEqual([]);
	});

	const agentsKeeps = async (
		name: string,
		more: Partial<RetentionDeps> = {},
		createdAt?: number,
	) => {
		const { deps, done } = fakeDeps({
			listDrives: async () => [drive(name, createdAt)],
			...more,
		});
		expect((await counts(deps)).drives).toEqual({ kept: 1, published: 0 });
		expect(done).toEqual([]);
	};

	test("agents drive: the current release's is kept", async () => {
		await agentsKeeps(agentsDrive(CURRENT));
	});

	test("agents drive: the previous release's is kept while the current one is under 48 h old", async () => {
		await agentsKeeps(agentsDrive(PREVIOUS));
	});

	test("agents drive: one under 48 h old is kept", async () => {
		await agentsKeeps("agent-tools-sfo1-aaaaaaaaaaaa", {}, NOW - 1.5 * DAY);
	});

	test("agents drive: with no release recorded, none is deleted", async () => {
		await agentsKeeps("agent-tools-sfo1-aaaaaaaaaaaa", {
			recentReleases: async () => [],
		});
	});

	test("agents drive: an older release's goes, and the previous release's once the current one is 48 h old", async () => {
		const { deps, done } = fakeDeps({
			recentReleases: async () => [
				{ ...CURRENT, releasedAt: new Date(NOW - 3 * DAY) },
				PREVIOUS,
			],
			listDrives: async () => [
				drive(agentsDrive(CURRENT)),
				drive(agentsDrive(PREVIOUS)),
				drive("agent-tools-sfo1-aaaaaaaaaaaa"),
			],
		});
		expect((await counts(deps)).drives).toEqual({
			kept: 1,
			published: 2,
		});
		expect(done).toEqual([
			agentsDrive(PREVIOUS),
			"agent-tools-sfo1-aaaaaaaaaaaa",
		]);
	});
});

describe("retireWorkspace", () => {
	let written: { set: Record<string, unknown>; where: unknown } | undefined;
	let steps: string[] = [];
	const step = (name: string) => async () => {
		steps.push(name);
	};
	let stillDue = [{ id: "ws_1" }];
	stub(db, {
		select: () => ({ from: () => ({ where: async () => stillDue }) }),
		update: () => ({
			set: (set: Record<string, unknown>) => ({
				where: (where: unknown) => ({
					returning: async () => {
						written = { set, where };
						steps.push("retire");
						return [{ id: "ws_1" }];
					},
				}),
			}),
		}),
	});
	stub(teardown, {
		teardownBox: async (name: string, drive?: string | null) => {
			steps.push(drive ? `delete ${name} ${drive}` : `delete ${name}`);
			return true;
		},
	});
	stub(sandboxSleep, { recordBootEnd: step("end boots") });
	stub(meter, { settleWorkspaceNow: step("settle") });
	stub(reap, { reapWorkspaceFiles: step("files") });

	async function retireAs(status: WaitStatus) {
		steps = [];
		expect(await retireWorkspace(row(1, status), NOW)).toBe(true);
		const condition = render(
			written?.where as Parameters<PgDialect["sqlToQuery"]>[0],
		);
		expect(condition.params).toEqual(
			expect.arrayContaining([
				"ws_1",
				"ws-box1",
				status,
				new Date(NOW - WAIT[status].ms).toISOString(),
			]),
		);
		expect(written?.set.providerSandboxId).toMatch(/^ws-ws_1[0-9a-f]{8}$/);
		expect(steps.at(-1)).toBe("delete ws-box1");
		return { sql: condition.sql, set: written?.set };
	}

	test("asleep: 30 days after last use, the one write retires it as an expired snapshot", async () => {
		const { sql, set } = await retireAs("asleep");
		expect(sql).toContain('"sandbox_expires_at" < now()');
		expect(set).toMatchObject({
			status: "failed",
			failureReason: "snapshot_expired",
			sandboxUrl: null,
		});
	});

	test("archived: 7 days after the archive, it ends its boots and settles, then retires, drops its files and deletes the box", async () => {
		const { sql, set } = await retireAs("archived");
		expect(sql).toContain('"deleted_at"');
		expect(set).not.toHaveProperty("status");
		expect(steps).toEqual([
			"end boots",
			"settle",
			"retire",
			"files",
			"delete ws-box1",
		]);
	});

	test("archived: a row woken since it was selected keeps its boots, its billing and its box", async () => {
		steps = [];
		stillDue = [];
		try {
			expect(await retireWorkspace(row(1, "archived"), NOW)).toBe(false);
		} finally {
			stillDue = [{ id: "ws_1" }];
		}
		expect(steps).toEqual([]);
	});

	test("a workspace's drive is taken off its row in the retire write, and deleted with its box", async () => {
		steps = [];
		expect(
			await retireWorkspace(
				{ ...row(1, "asleep"), workspaceDrive: "drive-ws-box1" },
				NOW,
			),
		).toBe(true);
		expect(written?.set).toMatchObject({ workspaceDrive: null });
		expect(steps.at(-1)).toBe("delete ws-box1 drive-ws-box1");
	});

	test("failed: 30 days after it failed, it is retired and stays failed", async () => {
		const { sql, set } = await retireAs("failed");
		expect(sql).toContain('"failed_at"');
		expect(set).not.toHaveProperty("status");
	});

	test("stuck creating: a day with no boot, it is retired as a failed create", async () => {
		const { sql, set } = await retireAs("provisioning");
		expect(sql).toContain('"started_at"');
		expect(set).toMatchObject({
			status: "failed",
			failureReason: "create_failed",
		});
	});
});

test("a retired row leaves the wait select: by its new status, or, keeping its status, because its new name is not listed", () => {
	const query = render(waitOverWhere(NOW, ["ws-a"]));
	expect(query.params).toEqual(
		expect.arrayContaining([
			"asleep",
			"archived",
			"failed",
			"provisioning",
			["ws-a"],
		]),
	);
	expect(query.sql.match(/= any\(/g)).toHaveLength(2);
});
