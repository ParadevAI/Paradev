import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaces, sandboxBundles } from "@superset/db/schema";
import {
	SANDBOX_AGENT_TOOLS_DRIVE_PATTERN,
	SANDBOX_WORKSPACE_DRIVE_PATTERN,
} from "@superset/shared/sandbox/contract";
import { and, desc, eq, gt } from "drizzle-orm";
import {
	DriveStillAttachedError,
	deleteDrive,
	type ListedSandbox,
	listProjectDrives,
	listProjectSandboxes,
} from "../../lib/sandbox";
import { isProductionDeployment } from "../../lib/sandbox/environment-build/deployment";
import { publishCloudWorkspaceJobs } from "./jobs";
import { namedDrives, namedSandboxes, teardownBox } from "./teardown";
import {
	DAY_MS,
	findPastWait,
	retireWorkspace,
	WAIT,
	type WaitingWorkspace,
} from "./wait";

export const RETENTION_JOB_PATH = "/api/cloud-workspaces/jobs/reap-retention";
export const RETENTION_ITEM_JOB_PATH =
	"/api/cloud-workspaces/jobs/reap-retention-item";

/** What nothing in production names goes this long after it was made. */
export const LEFTOVER_AGE_MS = 7 * DAY_MS;
/**
 * An agents drive younger than this is kept (a release publishes before it
 * records), and so is the previous release's until the current one is this old.
 */
const AGENTS_DRIVE_KEEP_MS = 2 * DAY_MS;

/** A few boxes running now: a listing without them is not the whole project. */
async function boxesRunningNow(now: number): Promise<string[]> {
	const rows = await db
		.select({ name: cloudWorkspaces.providerSandboxId })
		.from(cloudWorkspaces)
		.where(
			and(
				eq(cloudWorkspaces.provider, "vercel"),
				eq(cloudWorkspaces.status, "awake"),
				gt(cloudWorkspaces.sandboxExpiresAt, new Date(now + 60_000)),
			),
		)
		.limit(3);
	return rows.map((row) => row.name);
}

/** The current release and the one before it, newest first. */
async function recentReleases(): Promise<
	Array<{ sha: string; releasedAt: Date }>
> {
	return db
		.select({ sha: sandboxBundles.sha, releasedAt: sandboxBundles.releasedAt })
		.from(sandboxBundles)
		.orderBy(desc(sandboxBundles.releasedAt))
		.limit(2);
}

export type RetentionItem = { name: string; reason: string } & (
	| { rule: "workspace"; row: WaitingWorkspace }
	| { rule: "box" }
	| { rule: "drive"; createdAt: number }
);

const defaultRetentionDeps = {
	boxesRunningNow,
	listSandboxes: listProjectSandboxes,
	listDrives: listProjectDrives,
	findPastWait,
	retireWorkspace,
	namedSandboxes,
	namedDrives,
	recentReleases,
	teardownBox,
	deleteDrive,
	publish: (items: RetentionItem[]) =>
		publishCloudWorkspaceJobs<RetentionItem>(
			items.map((item) => ({
				path: RETENTION_ITEM_JOB_PATH,
				body: item,
				deduplicationId: `cleanup-${item.rule}-${item.name}`,
				// Vercel allows 20 deletes a second; a retire also settles billing.
				flowControl: {
					key: "cloud-workspace-cleanup",
					parallelism: 4,
					rate: 10,
				},
				// The next select is the retry.
				retries: 0,
				runLocally: (body) => reapRetentionItem(body),
			})),
		),
	log: (line: string) => console.log(line),
};
export type RetentionDeps = typeof defaultRetentionDeps;

type Drive = Awaited<ReturnType<RetentionDeps["listDrives"]>>[number];
type Ctx = {
	now: number;
	deps: RetentionDeps;
	boxes: ListedSandbox[];
	drives: Drive[];
};

type Verdict = { item: RetentionItem; keep?: string };

async function driveVerdicts(
	deps: RetentionDeps,
	drives: Drive[],
	now: number,
): Promise<Verdict[]> {
	const [current, previous] = await deps.recentReleases();
	const of = (release: { sha: string }, name: string) =>
		name.endsWith(`-${release.sha.slice(0, 12)}`);
	const previousKept =
		current && now - current.releasedAt.getTime() < AGENTS_DRIVE_KEEP_MS;
	const named = await deps.namedDrives(
		drives
			.map((drive) => drive.name)
			.filter((name) => SANDBOX_WORKSPACE_DRIVE_PATTERN.test(name)),
	);
	return drives.map((drive) => {
		const agents = SANDBOX_AGENT_TOOLS_DRIVE_PATTERN.test(drive.name);
		const age = now - drive.createdAt;
		const keep = SANDBOX_WORKSPACE_DRIVE_PATTERN.test(drive.name)
			? named.has(drive.name)
				? "a workspace row names it"
				: age < LEFTOVER_AGE_MS
					? "made less than 7 days ago"
					: undefined
			: !agents
				? "not a drive this job owns"
				: !current
					? "no current release recorded"
					: of(current, drive.name)
						? "the current release's"
						: previousKept && previous && of(previous, drive.name)
							? "the previous release's, kept 48 h after the current one"
							: age < AGENTS_DRIVE_KEEP_MS
								? "made less than 48 h ago"
								: undefined;
		return {
			keep,
			item: {
				rule: "drive",
				name: drive.name,
				createdAt: drive.createdAt,
				reason: agents
					? "not the current release's, nor the previous one's within 48 h"
					: "no workspace row names it, made more than 7 days ago",
			},
		};
	});
}

const RULES: Array<{ name: string; select: (ctx: Ctx) => Promise<Verdict[]> }> =
	[
		{
			name: "workspaces past their wait",
			select: async (ctx) =>
				(
					await ctx.deps.findPastWait(
						ctx.now,
						ctx.boxes.map((box) => box.name),
					)
				).map((row) => ({
					item: {
						rule: "workspace",
						name: row.id,
						row,
						reason: `${row.status} for more than ${WAIT[row.status].ms / DAY_MS} days`,
					},
				})),
		},
		{
			name: "boxes no live row names",
			select: async (ctx) => {
				const named = await ctx.deps.namedSandboxes(
					ctx.boxes.map((box) => box.name),
				);
				return ctx.boxes.map((box) => ({
					keep: named.has(box.name)
						? "a production row names it"
						: ctx.now - box.createdAt < LEFTOVER_AGE_MS
							? "made less than 7 days ago"
							: undefined,
					item: {
						rule: "box",
						name: box.name,
						reason: "no production row names it, made more than 7 days ago",
					},
				}));
			},
		},
		{
			name: "drives",
			select: (ctx) => driveVerdicts(ctx.deps, ctx.drives, ctx.now),
		},
	];

export type RetentionRun =
	| { skipped: "not production" }
	| { skipped: "listing incomplete"; reason: string }
	| { counts: Record<string, { kept: number; published: number }> };

/** Queues one item job per due item; queues nothing if the listing is incomplete. */
export async function selectCloudWorkspaceRetention({
	deps = defaultRetentionDeps,
	clock = Date.now,
}: {
	deps?: RetentionDeps;
	clock?: () => number;
} = {}): Promise<RetentionRun> {
	if (!isProductionDeployment()) return { skipped: "not production" };
	const now = clock();
	let ctx: Ctx;
	try {
		const expected = await deps.boxesRunningNow(now);
		const boxes = await deps.listSandboxes();
		const names = new Set(boxes.map((box) => box.name));
		const missing = expected.filter((name) => !names.has(name));
		if (!boxes.length || missing.length) {
			throw new Error(`listing is empty or lacks ${missing.join(", ")}`);
		}
		ctx = { now, deps, boxes, drives: await deps.listDrives() };
	} catch (error) {
		const reason = String(error).slice(0, 300);
		deps.log(`[cleanup] listing incomplete, queued nothing: ${reason}`);
		Sentry.captureMessage("cleanup job: listing incomplete, queued nothing", {
			level: "warning",
			extra: { reason },
		});
		return { skipped: "listing incomplete", reason };
	}
	const counts: Record<string, { kept: number; published: number }> = {};
	const due: RetentionItem[] = [];
	for (const rule of RULES) {
		const selected = await rule.select(ctx);
		const ruleDue = selected.flatMap((v) => (v.keep ? [] : [v.item]));
		due.push(...ruleDue);
		counts[rule.name] = {
			kept: selected.length - ruleDue.length,
			published: ruleDue.length,
		};
	}
	await deps.publish(due);
	deps.log(`[cleanup] selected ${JSON.stringify(counts)}`);
	return { counts };
}

/**
 * Checks one item again against the database now and deletes it. A failure
 * is logged and reported, and the next select queues the item again.
 */
export async function reapRetentionItem(
	item: RetentionItem,
	{
		deps = defaultRetentionDeps,
		clock = Date.now,
	}: { deps?: RetentionDeps; clock?: () => number } = {},
): Promise<"deleted" | "kept" | "failed" | "not production"> {
	if (!isProductionDeployment()) return "not production";
	const now = clock();
	const log = (action: string, reason: string) =>
		deps.log(
			`[cleanup] ${JSON.stringify({ rule: item.rule, name: item.name, action, reason })}`,
		);
	try {
		const deleted =
			item.rule === "workspace"
				? await deps.retireWorkspace(item.row, now)
				: item.rule === "box"
					? await deps.teardownBox(item.name)
					: !(await driveVerdicts(deps, [item], now))[0]?.keep &&
						(await deps.deleteDrive(item.name));
		if (deleted) {
			log("delete", item.reason);
			return "deleted";
		}
		log("keep", "not due any more: done already or changed since selected");
		return "kept";
	} catch (error) {
		if (item.rule === "drive" && error instanceof DriveStillAttachedError) {
			log("keep", error.message);
			return "kept";
		}
		log("failed", String(error).slice(0, 200));
		Sentry.captureException(error, {
			extra: { rule: item.rule, name: item.name },
		});
		return "failed";
	}
}
