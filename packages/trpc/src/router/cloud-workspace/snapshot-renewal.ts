import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import {
	cloudWorkspaceBoots,
	cloudWorkspaces,
	FIRST_VERSION,
} from "@superset/db/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { renewSavedSnapshot, savedSnapshotExpiry } from "../../lib/sandbox";

const DAY_MS = 24 * 60 * 60 * 1000;
const CALLS_AT_ONCE = 4;
/** Each row is read every PARTS days. RENEW_WITHIN_MS > 2 × PARTS days, so a row is read again before expiry after one missed run. */
export const PARTS = 3;
const RENEW_WITHIN_MS = 7 * DAY_MS;
const READ_BUDGET_MS = 150_000;
const READ_TIMEOUT_MS = 10_000;
const RENEW_START_BUDGET_MS = 170_000;
/** A fork, its lookup and its delete have 30 s each in `renewSavedSnapshot`, then one read. */
const RENEW_TIMEOUT_MS = 100_000;
/** 913 snapshots expire between 2026-12-20 and 2027-01-09, about 46 a day. */
export const MAX_RENEWALS_PER_RUN = 100;

export interface SnapshotRenewalDeps {
	boxNames: (part: number) => Promise<string[]>;
	expiry: (name: string) => Promise<Date | null>;
	renew: (name: string) => Promise<void>;
	now: () => number;
	renewTimeoutMs?: number;
}

const defaultDeps: SnapshotRenewalDeps = {
	boxNames: async (part) =>
		(
			await db
				.select({ name: cloudWorkspaces.providerSandboxId })
				.from(cloudWorkspaces)
				.where(
					and(
						eq(cloudWorkspaces.status, "asleep"),
						isNull(cloudWorkspaces.deletedAt),
						eq(cloudWorkspaces.version, FIRST_VERSION),
						sql`mod(abs(hashtext(${cloudWorkspaces.id}::text)), ${PARTS}) = ${part}`,
					),
				)
				.orderBy(
					sql`(select max(${cloudWorkspaceBoots.stoppedAt}) from ${cloudWorkspaceBoots} where ${cloudWorkspaceBoots.cloudWorkspaceId} = ${cloudWorkspaces.id}) asc nulls first`,
				)
		).map((row) => row.name),
	expiry: savedSnapshotExpiry,
	renew: renewSavedSnapshot,
	now: Date.now,
};

function within<T>(ms: number, work: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
	});
	return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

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
	const part = Math.floor(start / DAY_MS) % PARTS;
	const names = await deps.boxNames(part);
	const due: { name: string; expiresAt: number }[] = [];
	const counts = {
		part,
		rows: names.length,
		read: 0,
		readFailed: 0,
		notRead: 0,
	};
	await eachAtOnce(names, async (name) => {
		if (deps.now() > start + READ_BUDGET_MS) return void counts.notRead++;
		let expiresAt: number | undefined;
		try {
			expiresAt = (await within(READ_TIMEOUT_MS, deps.expiry(name)))?.getTime();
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
	await eachAtOnce(picked, async ({ name, expiresAt }) => {
		if (deps.now() > start + RENEW_START_BUDGET_MS) return void notRenewed++;
		const moved = await within(
			deps.renewTimeoutMs ?? RENEW_TIMEOUT_MS,
			deps.renew(name).then(() => deps.expiry(name)),
		).then(
			(after) => (after?.getTime() ?? 0) > expiresAt,
			() => false,
		);
		if (moved) renewed++;
		else failed.push(name);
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
			level:
				failed.length || result.notRenewed || counts.notRead
					? "error"
					: "warning",
			extra: result,
		});
	}
	return result;
}
