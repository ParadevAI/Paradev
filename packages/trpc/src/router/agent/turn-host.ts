import { latestBanEvent } from "@superset/auth/account-access";
import { db } from "@superset/db/client";
import { cloudWorkspaces, members } from "@superset/db/schema";
import { SANDBOX_API_CREDENTIAL_HEADER } from "@superset/shared/sandbox/gate";
import { TRPCError } from "@trpc/server";
import { and, eq, sql } from "drizzle-orm";
import { sandboxHostSecretFor } from "../../lib/sandbox";
import { sandboxCredentialHeader } from "../../lib/sandbox/access";
import { canOpenWorkspace } from "../cloud-workspace/access";
import { wakeCloudWorkspace } from "../cloud-workspace/wake";

export interface TurnHost {
	url: string;
	bearer: string;
	workspaceId: string;
}

export interface TurnHostAccess {
	host: TurnHost;
	modelHeaders: Record<string, string>;
}

const noAccess = () =>
	new TRPCError({
		code: "FORBIDDEN",
		message: "Agent may not use this workspace.",
	});

/**
 * The box a turn's tools run on, woken. The agent needs its own grant, and a
 * person acting through it must still be able to open the box themselves.
 */
export async function resolveTurnHost(turn: {
	agentId: string;
	organizationId: string;
	actingUserId: string;
	cloudWorkspaceId: string;
}): Promise<TurnHostAccess> {
	const row = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, turn.cloudWorkspaceId),
	});
	if (!row || row.organizationId !== turn.organizationId) throw noAccess();

	const { rows } = await db.execute<{ allowed: number }>(
		sql`select authz.check_permission('agent', ${turn.agentId}, 'can_operate', 'cloud_workspace', ${row.id}) as allowed`,
	);
	if (rows[0]?.allowed !== 1) throw noAccess();

	const membership = await db.query.members.findFirst({
		where: and(
			eq(members.userId, turn.actingUserId),
			eq(members.organizationId, row.organizationId),
		),
	});
	if (!membership || !(await canOpenWorkspace(row, turn.actingUserId))) {
		throw noAccess();
	}

	if (row.status === "archived" || row.status === "failed") {
		throw new TRPCError({ code: "NOT_FOUND", message: "Workspace is gone." });
	}
	if (row.status === "provisioning") {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "Workspace is still provisioning.",
		});
	}

	if ((await latestBanEvent(turn.actingUserId))?.banned) throw noAccess();
	const creatorAccess = row.createdByUserId
		? await latestBanEvent(row.createdByUserId)
		: undefined;
	const { hostTarget } = await wakeCloudWorkspace(row, {
		caller: "agent.turn",
	});

	return {
		host: {
			url: hostTarget,
			bearer: await sandboxHostSecretFor(row.id),
			workspaceId: row.id,
		},
		modelHeaders: {
			[SANDBOX_API_CREDENTIAL_HEADER]: await sandboxCredentialHeader(
				row.id,
				creatorAccess?.id,
			),
		},
	};
}
