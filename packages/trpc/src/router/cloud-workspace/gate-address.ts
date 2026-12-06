import { timingSafeEqual } from "node:crypto";
import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { SANDBOX_PORTS } from "@superset/shared/sandbox/contract";
import {
	sandboxGateApiKey,
	verifySandboxGateTicket,
} from "@superset/shared/sandbox/gate";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { env } from "../../env";
import { assertCloudAccess, assertMember } from "../../lib/cloud-guards";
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

/** Where the gate forwards a ticket's requests now. Never wakes; holds only a box still being made. */
export async function gateAddress(
	ticket: string,
	{
		polls = 60,
		sleep = () => new Promise((resolve) => setTimeout(resolve, 1_000)),
	}: { polls?: number; sleep?: () => Promise<unknown> } = {},
): Promise<GateAddress> {
	const claims = await verifySandboxGateTicket(env.SANDBOX_GATE_SECRET, ticket);
	if (!claims || claims.port !== SANDBOX_PORTS.hostService) return "refused";
	const ctx = {
		principal: { userId: claims.userId },
		session: null,
		activeOrganizationId: null,
		sandboxCaller: null,
	};
	for (let poll = 0; ; poll++) {
		const row = await db.query.cloudWorkspaces.findFirst({
			where: eq(cloudWorkspaces.id, claims.workspaceId),
		});
		if (!row) return "unknown";
		if (poll === 0) {
			try {
				await assertMember(ctx, row.organizationId);
				await assertCloudAccess(ctx, row.organizationId);
			} catch (error) {
				if (error instanceof TRPCError) return "refused";
				throw error;
			}
			if (!(await canOpenWorkspace(row, claims.userId))) return "refused";
		}
		if (row.status !== "provisioning") {
			return row.status === "awake" && row.sandboxUrl
				? { target: row.sandboxUrl }
				: "asleep";
		}
		if (poll >= polls) return "provisioning";
		await sleep();
	}
}
