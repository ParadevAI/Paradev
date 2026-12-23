import { signAgentSessionTicket } from "@superset/shared/usercontent";

const TICKET_SECONDS = 15 * 60;

export async function sessionStreamTicket(
	claims: { sessionId: string; userId: string },
	config: { secret: string; realtimeUrl: string; now: number },
) {
	const ticket = await signAgentSessionTicket(config.secret, {
		sessionId: claims.sessionId,
		scope: "agent",
		userId: claims.userId,
		exp: Math.floor(config.now / 1000) + TICKET_SECONDS,
	});
	return {
		url: `${config.realtimeUrl}/v2/agent-runtime/sessions/${claims.sessionId}/stream`,
		baseUrl: `${config.realtimeUrl}/v2/agent-runtime`,
		ticket,
		expiresInSeconds: TICKET_SECONDS,
	};
}
