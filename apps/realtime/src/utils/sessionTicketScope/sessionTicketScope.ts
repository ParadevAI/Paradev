import type { AgentSessionTicketScope } from "@superset/shared/usercontent";

const ALLOWS: Record<AgentSessionTicketScope, AgentSessionTicketScope[]> = {
	read: ["read"],
	write: ["read", "write"],
	delete: ["delete"],
};

export const ticketAllows = (
	ticket: AgentSessionTicketScope,
	needed: AgentSessionTicketScope,
) => ALLOWS[ticket].includes(needed);
