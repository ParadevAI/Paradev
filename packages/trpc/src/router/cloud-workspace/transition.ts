import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import type { CloudWorkspaceFailureReason } from "@superset/db/enums";
import type { StoredCloudWorkspaceStatus } from "@superset/db/schema";
import { cloudWorkspaces } from "@superset/db/schema";
import { isCloudUsageRefusal } from "@superset/shared/billing";
import { and, eq, inArray, type SQL } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import {
	type ControlScope,
	controlTags,
	logControl,
} from "../../lib/control-log";
import { nudge } from "../../lib/realtime";

/** For each status, the statuses a row may move to it from. */
const ALLOWED = {
	provisioning: ["archived"],
	awake: ["provisioning", "awake", "asleep", "archived"],
	asleep: ["awake", "archived"],
	failed: ["provisioning", "awake", "asleep"],
	archived: ["provisioning", "awake", "asleep", "failed"],
} as const satisfies Record<
	StoredCloudWorkspaceStatus,
	readonly StoredCloudWorkspaceStatus[]
>;

type Move<To extends StoredCloudWorkspaceStatus> = {
	id: string;
	to: To;
	from?: readonly (typeof ALLOWED)[To][number][];
	box?: string;
	set?: PgUpdateSetSource<typeof cloudWorkspaces>;
	where?: SQL;
};

async function moveCloudWorkspace<To extends StoredCloudWorkspaceStatus>({
	id,
	to,
	from = ALLOWED[to],
	box,
	set,
	where,
}: Move<To>): Promise<{ organizationId: string } | undefined> {
	const [moved] = await db
		.update(cloudWorkspaces)
		.set({ ...set, status: to })
		.where(
			and(
				eq(cloudWorkspaces.id, id),
				inArray(cloudWorkspaces.status, [...from]),
				box ? eq(cloudWorkspaces.providerSandboxId, box) : undefined,
				where,
			),
		)
		.returning({ organizationId: cloudWorkspaces.organizationId });
	return moved;
}

/**
 * The only writer of `status`. The provisioning job and a delete race on the
 * same row: a delete that lands while the box is being made must win, or the
 * job would flip an `archived` row back to `awake` and strand a billed sandbox
 * nothing lists. Returns undefined when the row was no longer in any of
 * `from`, or names a box other than `box`. A row that is live again drops its
 * failure; an archived one keeps why it failed. Only `failCloudWorkspace`
 * moves a row to `failed`.
 */
export function transitionCloudWorkspace<
	To extends Exclude<StoredCloudWorkspaceStatus, "failed">,
>(args: Move<To>): Promise<{ organizationId: string } | undefined> {
	return moveCloudWorkspace(
		args.to === "archived"
			? args
			: { ...args, set: { failureReason: null, failedAt: null, ...args.set } },
	);
}

/** With no `error` the failure is expected, as is an Autumn refusal: a warning, and no Sentry issue. */
export async function failCloudWorkspace(
	args: Omit<Move<"failed">, "id" | "to"> & {
		scope: ControlScope;
		reason: CloudWorkspaceFailureReason;
		error?: unknown;
	},
): Promise<boolean> {
	const { scope } = args;
	const changed = await moveCloudWorkspace({
		id: scope.cloudWorkspaceId,
		to: "failed",
		from: args.from,
		box: args.box,
		where: args.where,
		set: { ...args.set, failureReason: args.reason, failedAt: new Date() },
	});
	nudge(scope.organizationId, "cloud_workspaces");
	if (!changed) return false;
	const expected = args.error === undefined || isCloudUsageRefusal(args.error);
	logControl(
		"workspace.failed",
		scope,
		{ "failure.reason": args.reason },
		expected ? "warn" : "error",
	);
	if (!expected) {
		Sentry.captureException(args.error, { tags: controlTags(scope) });
	}
	return true;
}
