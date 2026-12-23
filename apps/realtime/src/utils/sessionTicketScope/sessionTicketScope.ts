import type { AgentSessionTicketScope } from "@superset/shared/usercontent";

/** `events` is the live stream and the history: everything the model saw or said. */
export type SessionAccess =
	| "head"
	| "events"
	| "transcript"
	| "append"
	| "inbox"
	| "delete";

const ALLOWS: Record<AgentSessionTicketScope, SessionAccess[]> = {
	read: ["head", "events"],
	debug: ["head", "events"],
	agent: ["head", "events"],
	write: ["head", "events", "transcript", "append", "inbox"],
	delete: ["delete"],
};

export const ticketAllows = (
	ticket: AgentSessionTicketScope,
	needed: SessionAccess,
) => ALLOWS[ticket].includes(needed);
