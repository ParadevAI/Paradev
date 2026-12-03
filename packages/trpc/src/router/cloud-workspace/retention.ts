import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaces, sandboxBundles } from "@superset/db/schema";
import {
	SANDBOX_AGENT_TOOLS_DRIVE_PATTERN,
	SANDBOX_TEMPLATE_DRIVE_PATTERN,
	SANDBOX_WORKSPACE_DRIVE_PATTERN,
} from "@superset/shared/sandbox/contract";
import { sendBatch } from "@vercel/queue";
import { and, desc, eq, gt } from "drizzle-orm";
import {
	deleteDrive,
	type ListedSandbox,
	listProjectDrives,
	listProjectSandboxes,
} from "../../lib/sandbox";
import { isProductionDeployment } from "../../lib/sandbox/environment-build/deployment";
import { namedDrives, namedSandboxes, teardownBox } from "./teardown";
import {
	DAY_MS,
	findPastWait,
	retireWorkspace,
	WAIT,
	type WaitingWorkspace,
} from "./wait";

const RETENTION_TOPIC = "cloud-workspace-cleanup";
const MESSAGE_RETENTION_SECONDS = 600;
const BATCH_SIZE = 100;

/** What nothing in production names goes this long after it was made. */
export const LEFTOVER_AGE_MS = 7 * DAY_MS;
/**
 * An agents drive younger than this is kept (a release publishes before it
 * records), and so is the previous release's until the current one is this old.
 */
const AGENTS_DRIVE_KEEP_MS = 2 * DAY_MS;
/** A build names its template drive within a minute of making it. */
const TEMPLATE_LEFTOVER_AGE_MS = 60 * 60 * 1000;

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
	publish: async (items: RetentionItem[]) => {
		let failed = 0;
		for (let start = 0; start < items.length; start += BATCH_SIZE) {
			const results = await sendBatch(
				RETENTION_TOPIC,
				items.slice(start, start + BATCH_SIZE).map((item) => ({
					payload: item,
					idempotencyKey: `cleanup-${item.rule}-${item.name}`,
					retentionSeconds: MESSAGE_RETENTION_SECONDS,
				})),
			);
			failed += results.filter((result) => result.status === "failed").length;
		}
		return failed;
	},
	log: (line: string) => console.log(line),
};
export type RetentionDeps = typeof defaultRetentionDeps;

type Drive = Awaited<ReturnType<RetentionDeps["listDrives"]>>[number];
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
			.filter(
				(name) =>
					SANDBOX_WORKSPACE_DRIVE_PATTERN.test(name) ||
					SANDBOX_TEMPLATE_DRIVE_PATTERN.test(name),
			),
	);
	return drives.map((drive) => {
		const agents = SANDBOX_AGENT_TOOLS_DRIVE_PATTERN.test(drive.name);
		const template = SANDBOX_TEMPLATE_DRIVE_PATTERN.test(drive.name);
		const age = now - drive.createdAt;
		const keep = drive.currentSandboxName
			? "a box holds it"
			: SANDBOX_WORKSPACE_DRIVE_PATTERN.test(drive.name)
				? named.has(drive.name)
					? "a workspace row names it"
					: age < LEFTOVER_AGE_MS
						? "made less than 7 days ago"
						: undefined
				: template
					? named.has(drive.name)
						? "a build names it"
						: age < TEMPLATE_LEFTOVER_AGE_MS
							? "made less than 1 h ago"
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
					: template
						? "no build names it, made more than 1 h ago"
						: "no workspace row names it, made more than 7 days ago",
			},
		};
	});
}

export async function selectCloudWorkspaceRetention({
	deps = defaultRetentionDeps,
	clock = Date.now,
}: {
	deps?: RetentionDeps;
	clock?: () => number;
} = {}) {
	if (!isProductionDeployment()) return { skipped: "not production" };
	const now = clock();
	let boxes: ListedSandbox[];
	let drives: Drive[];
	try {
		const expected = await deps.boxesRunningNow(now);
		boxes = await deps.listSandboxes();
		const names = new Set(boxes.map((box) => box.name));
		const missing = expected.filter((name) => !names.has(name));
		if (!boxes.length || missing.length) {
			throw new Error(`listing is empty or lacks ${missing.join(", ")}`);
		}
		drives = await deps.listDrives();
	} catch (error) {
		const reason = String(error).slice(0, 300);
		deps.log(`[cleanup] listing incomplete, queued nothing: ${reason}`);
		Sentry.captureMessage("cleanup job: listing incomplete, queued nothing", {
			level: "warning",
			extra: { reason },
		});
		return { skipped: "listing incomplete", reason };
	}
	const boxNames = boxes.map((box) => box.name);
	const named = await deps.namedSandboxes(boxNames);
	const rules: Record<string, Verdict[]> = {
		"workspaces past their wait": (await deps.findPastWait(now, boxNames)).map(
			(row) => ({
				item: {
					rule: "workspace",
					name: row.id,
					row,
					reason: `${row.status} for more than ${WAIT[row.status].ms / DAY_MS} days`,
				},
			}),
		),
		"boxes no live row names": boxes.map((box) => ({
			keep: named.has(box.name)
				? "a production row names it"
				: now - box.createdAt < LEFTOVER_AGE_MS
					? "made less than 7 days ago"
					: undefined,
			item: {
				rule: "box",
				name: box.name,
				reason: "no production row names it, made more than 7 days ago",
			},
		})),
		drives: await driveVerdicts(deps, drives, now),
	};
	const counts: Record<string, { kept: number; published: number }> = {};
	const due: RetentionItem[] = [];
	for (const [rule, verdicts] of Object.entries(rules)) {
		const ruleDue = verdicts.flatMap((v) => (v.keep ? [] : [v.item]));
		due.push(...ruleDue);
		counts[rule] = {
			kept: verdicts.length - ruleDue.length,
			published: ruleDue.length,
		};
	}
	const failed = await deps.publish(due);
	deps.log(
		`[cleanup] selected ${JSON.stringify(counts)}, not queued ${failed}`,
	);
	return { counts, failed };
}

export async function reapRetentionItem(
	item: RetentionItem,
	{
		deps = defaultRetentionDeps,
		clock = Date.now,
	}: { deps?: RetentionDeps; clock?: () => number } = {},
) {
	const log = (action: string, reason: string) =>
		deps.log(
			`[cleanup] ${JSON.stringify({ rule: item.rule, name: item.name, action, reason })}`,
		);
	if (!isProductionDeployment()) {
		log("skip", "not production");
		return "not production";
	}
	const now = clock();
	try {
		const deleted =
			item.rule === "workspace"
				? await deps.retireWorkspace(item.row, now)
				: item.rule === "box"
					? await deps.teardownBox(item.name)
					: (await driveVerdicts(deps, [item], now)).some((v) => !v.keep) &&
						(await deps.deleteDrive(item.name));
		if (deleted) {
			log("delete", item.reason);
			return "deleted";
		}
		log("keep", "not due any more: done already or changed since selected");
		return "kept";
	} catch (error) {
		log("failed", String(error).slice(0, 200));
		Sentry.captureException(error, {
			extra: { rule: item.rule, name: item.name },
		});
		return "failed";
	}
}
