import { finiteSeatLimit } from "@superset/shared/billing";
import { useEffect, useState } from "react";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

/**
 * The member cap and how much of it is taken. Like the server, it counts every
 * membership and pending invitation, and holds to a lower cap the organization
 * is switching to.
 */
export function useSeatCap({ enabled = true } = {}) {
	const { activePlan } = useCurrentPlan();
	const current = finiteSeatLimit(activePlan?.seatLimit);
	const next = finiteSeatLimit(activePlan?.scheduledSeatLimit);
	const scheduled = next !== null && (current === null || next < current);
	const limit = scheduled ? next : current;
	const countSeats = enabled && limit !== null;
	const { data: members } = cloudTrpc.organization.listMembers.useQuery(
		{
			includeDeactivated: true,
		},
		{ enabled: countSeats },
	);
	const { data: invitations } = cloudTrpc.organization.listInvitations.useQuery(
		undefined,
		{ enabled: countSeats },
	);
	const [now, setNow] = useState(Date.now);

	const expiries = (countSeats ? (invitations ?? []) : [])
		.map((invitation) => new Date(invitation.expiresAt).getTime())
		.filter((expiresAt) => expiresAt > now);
	const nextExpiry = expiries.length > 0 ? Math.min(...expiries) : null;
	useEffect(() => {
		if (nextExpiry === null) return;
		const timer = setTimeout(
			() => setNow(Math.max(Date.now(), nextExpiry)),
			nextExpiry - Date.now(),
		);
		return () => clearTimeout(timer);
	}, [nextExpiry]);

	const used = members?.length ?? 0;
	const loaded = members !== undefined && invitations !== undefined;

	return {
		limit,
		scheduled,
		used,
		pending: expiries.length,
		loaded,
		atLimit: limit !== null && loaded && used + expiries.length >= limit,
	};
}
