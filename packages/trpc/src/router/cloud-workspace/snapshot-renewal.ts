import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import {
	cloudWorkspaceBoots,
	cloudWorkspaces,
	FIRST_VERSION,
} from "@superset/db/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { renewSavedSnapshot, savedSnapshotExpiry } from "../../lib/sandbox";

const CALLS_AT_ONCE = 4;
const READ_BUDGET_MS = 150_000;
const RUN_BUDGET_MS = 270_000;
const RENEW_WITHIN_MS = 7 * 24 * 60 * 60 * 1000;
/** 913 snapshots expire between 2026-12-20 and 2027-01-09, about 46 a day. */
export const MAX_RENEWALS_PER_RUN = 100;

export interface SnapshotRenewalDeps {
	boxNames: () => Promise<string[]>;
	expiry: (name: string) => Promise<Date | null>;
	renew: (name: string) => Promise<void>;
	now: () => number;
}

const defaultDeps: SnapshotRenewalDeps = {
	boxNames: async () =>
		(
			await db
				.select({ name: cloudWorkspaces.providerSandboxId })
				.from(cloudWorkspaces)
				.where(
					and(
						eq(cloudWorkspaces.status, "asleep"),
						isNull(cloudWorkspaces.deletedAt),
						eq(cloudWorkspaces.version, FIRST_VERSION),
					),
				)
				// Longest idle first: a read cut short by the budget skips the snapshots that expire last.
				.orderBy(
					sql`(select max(${cloudWorkspaceBoots.stoppedAt}) from ${cloudWorkspaceBoots} where ${cloudWorkspaceBoots.cloudWorkspaceId} = ${cloudWorkspaces.id}) asc nulls first`,
				)
		).map((row) => row.name),
	expiry: savedSnapshotExpiry,
	renew: renewSavedSnapshot,
	now: Date.now,
};

async function eachAtOnce<T>(items: T[], run: (item: T) => Promise<void>) {
	const queue = [...items];
	const next = async () => {
		for (let item = queue.shift(); item; item = queue.shift()) await run(item);
	};
	await Promise.all(Array.from({ length: CALLS_AT_ONCE }, next));
}

/** Renews each saved snapshot that expires within a week. Never changes the saved box or its row. */
export async function renewExpiringSnapshots(deps = defaultDeps) {
	const start = deps.now();
	const names = await deps.boxNames();
	const due: { name: string; expiresAt: number }[] = [];
	const counts = { rows: names.length, read: 0, readFailed: 0, notRead: 0 };
	await eachAtOnce(names, async (name) => {
		if (deps.now() > start + READ_BUDGET_MS) return void counts.notRead++;
		let expiresAt: number | undefined;
		try {
			expiresAt = (await deps.expiry(name))?.getTime();
			counts.read++;
		} catch {
			return void counts.readFailed++;
		}
		if (
			expiresAt &&
			expiresAt > deps.now() &&
			expiresAt - deps.now() < RENEW_WITHIN_MS
		) {
			due.push({ name, expiresAt });
		}
	});
	due.sort((a, b) => a.expiresAt - b.expiresAt);
	const picked = due.slice(0, MAX_RENEWALS_PER_RUN);
	const failed: string[] = [];
	let renewed = 0;
	let notRenewed = 0;
	await eachAtOnce(picked, async ({ name }) => {
		if (deps.now() > start + RUN_BUDGET_MS) return void notRenewed++;
		await deps.renew(name).then(
			() => void renewed++,
			() => void failed.push(name),
		);
	});
	const result = {
		...counts,
		due: due.length,
		renewed,
		failed,
		notRenewed: notRenewed + due.length - picked.length,
	};
	if (
		failed.length ||
		result.notRenewed ||
		counts.readFailed ||
		counts.notRead
	) {
		Sentry.captureMessage("Saved snapshot renewal", {
			level: failed.length || result.notRenewed ? "error" : "warning",
			extra: result,
		});
	}
	return result;
}
