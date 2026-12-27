import {
	createSandboxAccess,
	type SandboxGrant,
} from "@superset/shared/sandbox/access";
import { createHostTickets } from "@superset/shared/sandbox/host-tickets";
import { apiClient } from "@/lib/trpc/client";

export type SandboxAccess = SandboxGrant;

const tickets = createHostTickets();
/** Gate URLs known before any grant: from the gate origin, or from a create. */
const heldUrlByWorkspaceId = new Map<string, string>();

const access = createSandboxAccess<SandboxAccess>(
	async (workspaceId, wake) => {
		const granted = await apiClient.cloudWorkspace.access.mutate(
			{ id: workspaceId, wake },
			{ context: { skipBatch: wake } },
		);
		return {
			url: granted.url,
			token: granted.token,
			expiresAt: new Date(granted.expiresAt).getTime(),
		};
	},
	{
		onGrant: (grant) => tickets.set(grant.url, grant.token),
	},
);

export function getSandboxAccess(workspaceId: string): SandboxAccess | null {
	return access.get(workspaceId);
}

export function sandboxHostUrlFor(workspaceId: string): string | null {
	return (
		access.get(workspaceId)?.url ??
		heldUrlByWorkspaceId.get(workspaceId) ??
		null
	);
}

/** True when this host id is a cloud workspace whose sandbox has an address. */
export function isSandboxHost(machineId: string): boolean {
	return sandboxHostUrlFor(machineId) !== null;
}

/** Requests to `url` wait for `until`, then carry the ticket it set. */
export function holdSandboxHost(
	workspaceId: string,
	url: string,
	until: Promise<unknown>,
): void {
	heldUrlByWorkspaceId.set(workspaceId, url);
	tickets.hold(url, until);
}

export function holdSandboxHostUnlessKnown(
	workspaceId: string,
	url: string,
	until: () => Promise<unknown>,
): void {
	heldUrlByWorkspaceId.set(workspaceId, url);
	tickets.holdUnlessKnown(url, until);
}

export const sandboxTicketHeld = tickets.hasOrAwaits;

export function setSandboxTicket(url: string, token: string): void {
	if (tickets.hasOrAwaits(url)) tickets.set(url, token);
}

/** A gate URL gets its ticket or no bearer; only a relay URL gets the user's JWT. */
export async function sandboxBearer(
	hostUrl: string,
	jwt: () => Promise<string | null>,
): Promise<string | null> {
	await tickets.held(hostUrl);
	return tickets.usesJwt(hostUrl) ? jwt() : tickets.get(hostUrl);
}

/** A held URL with no grant yet (a box still being made) uses the ticket its hold set. */
export async function sandboxSocketToken(
	workspaceId: string,
	hostUrl: string,
): Promise<string> {
	if (!access.get(workspaceId)) {
		const held = await sandboxBearer(hostUrl, async () => null).catch(
			() => null,
		);
		if (held) return held;
	}
	return (await access.ensure(workspaceId)).token;
}

export const ensureSandboxAccess = access.ensure;
export const addressSandboxAccess = access.address;
export const wakeSandboxAccess = access.wake;

export function clearSandboxAccess(workspaceId: string): void {
	heldUrlByWorkspaceId.delete(workspaceId);
	access.clear(workspaceId);
}

export function pruneSandboxAccess(keepIds: ReadonlySet<string>): void {
	for (const workspaceId of heldUrlByWorkspaceId.keys()) {
		if (!keepIds.has(workspaceId)) heldUrlByWorkspaceId.delete(workspaceId);
	}
	access.prune(keepIds);
}
