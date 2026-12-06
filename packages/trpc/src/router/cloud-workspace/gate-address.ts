import { timingSafeEqual } from "node:crypto";
import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import {
	sandboxGateApiKey,
	verifySandboxGateTicket,
} from "@superset/shared/sandbox/gate";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { env } from "../../env";
import { assertCloudAccess, assertMember } from "../../lib/cloud-guards";
import { canOpenWorkspace } from "./access";
import { isWaking } from "./wake-lock";

export type GateAddress = { target: string } | "asleep" | "refused";

export async function isGateKey(header: string | null): Promise<boolean> {
	const presented = Buffer.from(header?.replace(/^Bearer /, "") ?? "");
	const expected = Buffer.from(
		await sandboxGateApiKey(env.SANDBOX_GATE_SECRET),
	);
	return (
		presented.length === expected.length && timingSafeEqual(presented, expected)
	);
}

/**
 * Where the gate forwards a ticket's requests now. Never wakes: a box being
 * made or woken is waited for, up to `timeoutMs`; any other box is asleep.
 */
export async function gateAddress(
	ticket: string,
	{ pollMs = 1_000, timeoutMs = 60_000 } = {},
): Promise<GateAddress> {
	const claims = await verifySandboxGateTicket(env.SANDBOX_GATE_SECRET, ticket);
	if (!claims) return "refused";
	const ctx = {
		principal: { userId: claims.userId },
		session: null,
		activeOrganizationId: null,
		sandboxCaller: null,
	};
	const deadline = Date.now() + timeoutMs;
	for (let checked = false; ; checked = true) {
		const row = await db.query.cloudWorkspaces.findFirst({
			where: eq(cloudWorkspaces.id, claims.workspaceId),
		});
		if (!row) return "refused";
		if (!checked) {
			try {
				await assertMember(ctx, row.organizationId);
				await assertCloudAccess(ctx, row.organizationId);
			} catch (error) {
				if (error instanceof TRPCError) return "refused";
				throw error;
			}
			if (!(await canOpenWorkspace(row, claims.userId))) return "refused";
		}
		const pending =
			row.status === "provisioning" ||
			((row.status === "awake" || row.status === "asleep") &&
				(await isWaking(row.id)));
		if (!pending) {
			return row.status === "awake" && row.sandboxUrl
				? { target: row.sandboxUrl }
				: "asleep";
		}
		if (Date.now() >= deadline) return "asleep";
		await new Promise((resolve) => setTimeout(resolve, pollMs));
	}
}
