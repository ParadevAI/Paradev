import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import {
	cloudWorkspaceBoots,
	cloudWorkspaces,
	FIRST_VERSION,
} from "@superset/db/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import {
	readSavedBox,
	SandboxUnavailableError,
	type SavedBoxRead,
} from "../../lib/sandbox";
import { failCloudWorkspace } from "./transition";

const READS_AT_ONCE = 4;
const BUDGET_MS = 240_000;
/** 63 were found at once on 2026-12-10, and about 36 a day were due to expire that week. */
export const MAX_FAILS_PER_RUN = 100;

type SavedBox = Pick<
	typeof cloudWorkspaces.$inferSelect,
	"id" | "organizationId" | "providerSandboxId"
>;

export interface StorageCheckDeps {
	savedBoxes: () => Promise<SavedBox[]>;
	readSavedBox: (name: string) => Promise<SavedBoxRead | null>;
	fail: typeof failCloudWorkspace;
	now: () => number;
}

export const savedBoxesWhere = and(
	eq(cloudWorkspaces.status, "asleep"),
	isNull(cloudWorkspaces.deletedAt),
	eq(cloudWorkspaces.version, FIRST_VERSION),
);

const defaultDeps: StorageCheckDeps = {
	savedBoxes: () =>
		db
			.select({
				id: cloudWorkspaces.id,
				organizationId: cloudWorkspaces.organizationId,
				providerSandboxId: cloudWorkspaces.providerSandboxId,
			})
			.from(cloudWorkspaces)
			.where(savedBoxesWhere)
			// Longest idle first: its snapshot expires soonest, and a run cut short by the budget skips the newest.
			.orderBy(
				sql`(select max(${cloudWorkspaceBoots.stoppedAt}) from ${cloudWorkspaceBoots} where ${cloudWorkspaceBoots.cloudWorkspaceId} = ${cloudWorkspaces.id}) asc nulls first`,
			),
	readSavedBox,
	fail: failCloudWorkspace,
	now: Date.now,
};

const deletedWhileStopped = (read: SavedBoxRead | null) =>
	read?.status === "stopped" && read.snapshotStatus === "deleted";

/** Fails each asleep saved box whose snapshot two reads find deleted, before its user opens it. */
export async function checkSavedBoxes(deps = defaultDeps) {
	const deadline = deps.now() + BUDGET_MS;
	const queue = await deps.savedBoxes();
	const counts = {
		rows: queue.length,
		saved: 0,
		expired: 0,
		missing: 0,
		unsure: 0,
		errors: 0,
		rateLimited: 0,
		notReached: 0,
	};
	const expired: SavedBox[] = [];
	const check = async (row: SavedBox) => {
		const first = await deps.readSavedBox(row.providerSandboxId);
		if (!first) return counts.missing++;
		if (first.snapshotStatus === "created") return counts.saved++;
		if (!deletedWhileStopped(first)) return counts.unsure++;
		const second = await deps.readSavedBox(row.providerSandboxId);
		if (
			!deletedWhileStopped(second) ||
			second?.snapshotId !== first.snapshotId
		) {
			return counts.unsure++;
		}
		counts.expired++;
		expired.push(row);
	};
	const next = async () => {
		for (let row = queue.shift(); row; row = queue.shift()) {
			if (deps.now() > deadline) {
				counts.notReached += queue.length + 1;
				queue.length = 0;
				return;
			}
			await check(row).catch((error) => {
				if (error?.response?.status === 429) counts.rateLimited++;
				else counts.errors++;
			});
		}
	};
	await Promise.all(Array.from({ length: READS_AT_ONCE }, next));
	if (expired.length > MAX_FAILS_PER_RUN) {
		Sentry.captureMessage(
			"Saved box check found too many deleted snapshots; failed none",
			{ level: "error", extra: counts },
		);
		return { ...counts, failed: 0, aborted: true };
	}
	for (const row of expired) {
		await deps.fail({
			scope: { cloudWorkspaceId: row.id, organizationId: row.organizationId },
			from: ["asleep"],
			box: row.providerSandboxId,
			reason: "snapshot_expired",
			error: new SandboxUnavailableError(row.providerSandboxId),
		});
	}
	if (
		expired.length + counts.errors + counts.rateLimited + counts.notReached >
		0
	) {
		Sentry.captureMessage("Saved box check", {
			level: expired.length ? "error" : "warning",
			extra: counts,
		});
	}
	return { ...counts, failed: expired.length, aborted: false };
}
