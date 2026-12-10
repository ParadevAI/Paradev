import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import type { CloudWorkspaceFailureReason } from "@superset/db/enums";
import { cloudWorkspaceBoots, cloudWorkspaces } from "@superset/db/schema";
import { and, eq, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import { controlTags, logControl } from "../../lib/control-log";
import { nudge } from "../../lib/realtime";
import { stopSandbox } from "../../lib/sandbox";
import { settleWorkspaceNow } from "./meter";
import { nextSandboxNameFor } from "./provision";
import { ARCHIVE_GRACE_SECONDS, reapWorkspaceFiles } from "./reap";
import { recordBootEnd } from "./sandbox-sleep";
import { anyOf, teardownBox } from "./teardown";

export const DAY_MS = 24 * 60 * 60 * 1000;

const at = (cutoff: Date) => sql`${cutoff.toISOString()}::timestamptz`;
const noBootAfter = (cutoff: Date, open: boolean) =>
	sql`not exists (select 1 from ${cloudWorkspaceBoots} where ${cloudWorkspaceBoots.cloudWorkspaceId} = ${cloudWorkspaces.id} and (${cloudWorkspaceBoots.startedAt} >= ${at(cutoff)}${open ? sql` or ${cloudWorkspaceBoots.stoppedAt} is null or ${cloudWorkspaceBoots.stoppedAt} >= ${at(cutoff)}` : sql``}))`;
const notArchived = isNull(cloudWorkspaces.deletedAt);

/**
 * The wait table: how long a workspace not in use keeps its box, and
 * what the retire write makes it. A row whose status stays (`failAs` null) is
 * selected only while its box is listed, which a retired name never is.
 */
export const WAIT = {
	asleep: {
		ms: 30 * DAY_MS,
		failAs: "snapshot_expired",
		// A wake writes its boot before Vercel resumes the box, so one in flight keeps the row.
		since: (cutoff: Date) =>
			and(
				notArchived,
				lt(cloudWorkspaces.createdAt, cutoff),
				or(
					isNull(cloudWorkspaces.sandboxExpiresAt),
					lt(cloudWorkspaces.sandboxExpiresAt, cutoff),
					// Only a session a stopped boot recorded: billing off writes no boots, and then the expiry is the only clock.
					and(
						lt(cloudWorkspaces.sandboxExpiresAt, sql`now()`),
						sql`exists (select 1 from ${cloudWorkspaceBoots} where ${cloudWorkspaceBoots.cloudWorkspaceId} = ${cloudWorkspaces.id} and ${cloudWorkspaceBoots.vercelSessionId} = ${cloudWorkspaces.sandboxSessionId} and ${cloudWorkspaceBoots.stoppedAt} is not null)`,
					),
				),
				noBootAfter(cutoff, true),
			),
	},
	archived: {
		ms: ARCHIVE_GRACE_SECONDS * 1000,
		failAs: null,
		since: (cutoff: Date) =>
			sql`coalesce(${cloudWorkspaces.deletedAt}, ${cloudWorkspaces.updatedAt}) < ${at(cutoff)}`,
	},
	failed: {
		ms: 30 * DAY_MS,
		failAs: null,
		since: (cutoff: Date) =>
			and(
				notArchived,
				sql`coalesce(${cloudWorkspaces.failedAt}, ${cloudWorkspaces.updatedAt}) < ${at(cutoff)}`,
			),
	},
	provisioning: {
		ms: DAY_MS,
		failAs: "create_failed",
		// An unarchive moves an old row to provisioning, so `updated_at` counts too.
		since: (cutoff: Date) =>
			and(
				notArchived,
				lt(cloudWorkspaces.createdAt, cutoff),
				lt(cloudWorkspaces.updatedAt, cutoff),
				noBootAfter(cutoff, false),
			),
	},
} satisfies Record<
	string,
	{
		ms: number;
		failAs: CloudWorkspaceFailureReason | null;
		since: (cutoff: Date) => SQL | undefined;
	}
>;

export type WaitStatus = keyof typeof WAIT;
const WAIT_STATUSES = Object.keys(WAIT) as WaitStatus[];

/** Still in `status` and still past its wait: the condition of the one retire write. */
function pastWait(status: WaitStatus, now: number): SQL {
	return and(
		eq(cloudWorkspaces.provider, "vercel"),
		eq(cloudWorkspaces.status, status),
		WAIT[status].since(new Date(now - WAIT[status].ms)),
	) as SQL;
}

/** Every workspace past its wait, as one select. */
export function waitOverWhere(now: number, listed: readonly string[]): SQL {
	const isListed = anyOf(cloudWorkspaces.providerSandboxId, listed);
	return or(
		...WAIT_STATUSES.map((status) =>
			WAIT[status].failAs
				? pastWait(status, now)
				: and(pastWait(status, now), isListed),
		),
	) as SQL;
}

export interface WaitingWorkspace {
	id: string;
	organizationId: string;
	providerSandboxId: string;
	workspaceDrive: string | null;
	status: WaitStatus;
}

export async function findPastWait(
	now: number,
	listed: readonly string[],
): Promise<WaitingWorkspace[]> {
	const rows = await db
		.select({
			id: cloudWorkspaces.id,
			organizationId: cloudWorkspaces.organizationId,
			providerSandboxId: cloudWorkspaces.providerSandboxId,
			workspaceDrive: cloudWorkspaces.workspaceDrive,
			status: cloudWorkspaces.status,
		})
		.from(cloudWorkspaces)
		.where(waitOverWhere(now, listed));
	return rows.filter((row): row is WaitingWorkspace => row.status in WAIT);
}

/**
 * teardown(row): one conditional write takes the box name off the row, and
 * its status with it, while it is still in its status and past its wait;
 * then the box is deleted. A wake that lands first wins and this returns
 * false; "left" when the box or its drive stays for the leftover rule. A
 * running box is stopped and kept for the next pass: Vercel reports a
 * session's CPU and egress only once it is stopped, and drops the sessions of
 * a deleted box. Its boots are settled before the delete. An archived row's
 * files go with the box.
 */
export async function retireWorkspace(
	row: WaitingWorkspace,
	now: number,
): Promise<boolean | "left"> {
	const scope = {
		cloudWorkspaceId: row.id,
		organizationId: row.organizationId,
	};
	const due = and(
		eq(cloudWorkspaces.id, row.id),
		eq(cloudWorkspaces.providerSandboxId, row.providerSandboxId),
		pastWait(row.status, now),
	);
	if (row.status !== "asleep") {
		const [still] = await db
			.select({ id: cloudWorkspaces.id })
			.from(cloudWorkspaces)
			.where(due);
		if (!still) return false;
		const stopped = await stopSandbox(row.providerSandboxId).catch((error) => {
			Sentry.captureException(error, { tags: controlTags(scope) });
			return null;
		});
		if (stopped?.wasRunning) {
			await recordBootEnd(scope, {
				sessionId: stopped.sessionId,
				reason: row.status === "archived" ? "archived" : "failed",
			});
			return false;
		}
	}
	if (row.status === "archived") {
		await recordBootEnd(scope, { sessionId: null, reason: "archived" });
	}
	await settleWorkspaceNow(row.id).catch((error) =>
		console.error(`[cloud-workspace] ${row.id} final settle failed`, error),
	);
	const failAs = WAIT[row.status].failAs;
	const [retired] = await db
		.update(cloudWorkspaces)
		.set({
			...(failAs && {
				status: "failed" as const,
				failureReason: failAs,
				failedAt: new Date(now),
				sandboxUrl: null,
			}),
			providerSandboxId: nextSandboxNameFor(row.id),
			workspaceDrive: null,
		})
		.where(due)
		.returning({ id: cloudWorkspaces.id });
	if (!retired) return false;
	if (row.status === "archived") await reapWorkspaceFiles(row.id);
	if (failAs) {
		logControl("workspace.failed", scope, { "failure.reason": failAs }, "warn");
		nudge(row.organizationId, "cloud_workspaces");
	}
	return (
		(await teardownBox(row.providerSandboxId, row.workspaceDrive)) || "left"
	);
}
