import { db } from "@superset/db/client";
import type {
	cloudWorkspaces,
	StoredCloudWorkspaceStatus,
} from "@superset/db/schema";
import { waitUntil } from "@vercel/functions";
import { logControl } from "../../lib/control-log";
import { failChatMovesTo } from "../chat-move/utils/failChatMovesTo";
import {
	type CloudWorkspaceActor,
	recordCloudWorkspaceActivity,
} from "./activity";
import { queueReap } from "./reap";
import { transitionCloudWorkspace } from "./transition";

type CloudWorkspaceRow = Pick<
	typeof cloudWorkspaces.$inferSelect,
	| "id"
	| "organizationId"
	| "status"
	| "provider"
	| "providerSandboxId"
	| "sandboxSessionId"
>;

/**
 * Archives the workspace from any live state. Its box keeps running until
 * the reap stops it, so an undo is instant; the cleanup job deletes it after
 * the grace period. Returns false when the row was no longer live.
 */
export async function archiveCloudWorkspace(
	row: CloudWorkspaceRow,
	actor: CloudWorkspaceActor,
	trigger: "user" | "account_purge" | "snapshot_expired",
	/** Archives only from these statuses and only while the row still names this box. */
	guard?: { from: readonly StoredCloudWorkspaceStatus[]; box: string },
): Promise<boolean> {
	const archivedAt = new Date();
	// From any state, provisioning included: the job checks the row
	// before it marks it ready and stops its box when this won. Only a
	// status: the cleanup job deletes the box once the grace is over.
	const archived = await transitionCloudWorkspace({
		id: row.id,
		from: guard?.from ?? ["provisioning", "awake", "asleep", "failed"],
		box: guard?.box,
		to: "archived",
		set: { sandboxUrl: null, deletedAt: archivedAt },
	});
	if (!archived) return false;
	logControl(
		"workspace.archived",
		{ cloudWorkspaceId: row.id, organizationId: row.organizationId },
		{ trigger, "workspace.from_status": row.status },
	);
	waitUntil(
		failChatMovesTo(row, "The cloud workspace was deleted").catch((error) =>
			console.error(
				`[cloud-workspace] could not fail the chat moves into ${row.id}`,
				error,
			),
		),
	);
	// A row from a retired provider has no sandbox left to keep.
	if (row.provider === "vercel") {
		await queueReap(
			{ cloudWorkspaceId: row.id, archivedAt: archivedAt.toISOString() },
			row,
		).catch((error) =>
			console.error(
				`[cloud-workspace] could not stop the box of ${row.id}; the cleanup job deletes it after the grace`,
				error,
			),
		);
	}
	await recordCloudWorkspaceActivity(db, row.id, actor, {
		event: "archived",
	}).catch((error) => {
		console.error(
			`[cloud-workspace] ${row.id} archive activity write failed`,
			error,
		);
	});
	return true;
}
