import { timingSafeEqual } from "node:crypto";
import { acceptsCredential } from "@superset/auth/account-access";
import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import { SANDBOX_PORTS } from "@superset/shared/sandbox/contract";
import {
	sandboxGateApiKey,
	verifySandboxGateTicket,
} from "@superset/shared/sandbox/gate";
import { eq } from "drizzle-orm";
import { env } from "../../env";
import { isMember } from "../../lib/cloud-guards";
import { canOpenWorkspace } from "./access";

export type GateAddress =
	| { target: string }
	| "asleep"
	| "provisioning"
	| "refused"
	| "unknown";

export async function isGateKey(header: string | null): Promise<boolean> {
	const presented = Buffer.from(header?.replace(/^Bearer /, "") ?? "");
	const expected = Buffer.from(
		await sandboxGateApiKey(env.SANDBOX_GATE_SECRET),
	);
	return (
		presented.length === expected.length && timingSafeEqual(presented, expected)
	);
}

export async function activeGateTicket(ticket: string) {
	const claims = await verifySandboxGateTicket(env.SANDBOX_GATE_SECRET, ticket);
	if (!claims) return null;
	const issuedAt = claims.issuedAtMs ? new Date(claims.issuedAtMs) : null;
	return (await acceptsCredential(claims.userId, issuedAt)) ? claims : null;
}

/** Where the gate forwards a ticket's requests now. Never wakes; holds only a box still being made. */
export async function gateAddress(
	ticket: string,
	{
		deadlineMs = 55_000,
		now = Date.now,
		sleep = () => new Promise((resolve) => setTimeout(resolve, 1_000)),
	}: {
		deadlineMs?: number;
		now?: () => number;
		sleep?: () => Promise<unknown>;
	} = {},
): Promise<GateAddress> {
	const claims = await activeGateTicket(ticket);
	if (!claims || claims.port !== SANDBOX_PORTS.hostService) return "refused";
	const deadline = now() + deadlineMs;
	for (let checked = false; ; checked = true) {
		const row = await db.query.cloudWorkspaces.findFirst({
			where: eq(cloudWorkspaces.id, claims.workspaceId),
		});
		if (!row) return "unknown";
		if (
			!checked &&
			!(
				(await isMember(memberContext(claims.userId), row.organizationId)) &&
				(await canOpenWorkspace(row, claims.userId))
			)
		) {
			return "refused";
		}
		if (row.status === "awake" && row.sandboxUrl) {
			return { target: row.sandboxUrl };
		}
		if (isLiveCloudWorkspaceStatus(row.status)) return "asleep";
		if (row.status !== "provisioning") return "unknown";
		if (now() >= deadline) return "provisioning";
		await sleep();
	}
}

const memberContext = (userId: string) => ({
	principal: { userId },
	session: null,
	activeOrganizationId: null,
	sandboxCaller: null,
});
