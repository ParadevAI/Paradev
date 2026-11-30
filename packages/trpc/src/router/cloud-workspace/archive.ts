import { db } from "@superset/db/client";
import type { cloudWorkspaces } from "@superset/db/schema";
import { waitUntil } from "@vercel/functions";
import { logControl } from "../../lib/control-log";
import { deleteSandbox } from "../../lib/sandbox";
import { failChatMovesTo } from "../chat-move/utils/failChatMovesTo";
import {
	type CloudWorkspaceActor,
	recordCloudWorkspaceActivity,
} from "./activity";
import { settleWorkspaceNow } from "./meter";
import { queueReap, reapWorkspaceFiles } from "./reap";
import { recordBootEnd } from "./sandbox-sleep";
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
 * the reap stops it, so an undo is instant; the reap deletes it after the
 * grace period. Returns false when the row was no longer live.
 */
export async function archiveCloudWorkspace(
	row: CloudWorkspaceRow,
	actor: CloudWorkspaceActor,
	trigger: "user" | "account_purge",
): Promise<boolean> {
	const archivedAt = new Date();
	// From any state, provisioning included: the job checks the row
	// before it marks it ready and tears its box down when this won.
	const archived = await transitionCloudWorkspace({
		id: row.id,
		from: ["provisioning", "awake", "asleep", "failed"],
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
		failChatMovesTo(row.id, "The cloud workspace was deleted").catch((error) =>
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
		).catch(async (error) => {
			console.error(
				`[cloud-workspace] could not queue the reap for ${row.id}`,
				error,
			);
			await recordBootEnd(
				{ cloudWorkspaceId: row.id, organizationId: row.organizationId },
				{
					sessionId: null,
					reason: "archived",
				},
			);
			await settleWorkspaceNow(row.id).catch((meterError) =>
				console.error(
					`[cloud-workspace] ${row.id} final meter failed`,
					meterError,
				),
			);
			await deleteSandbox(row.providerSandboxId);
			await reapWorkspaceFiles(row.id);
		});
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
