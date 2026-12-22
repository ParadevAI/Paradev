import {
	type AppendInput,
	httpSessionLog,
	type SessionLogClient,
	SessionLogGone,
	type TranscriptRow,
} from "@superset/dev-runtime/sessionLog";
import {
	type AgentSessionTicketScope,
	signAgentSessionTicket,
} from "@superset/shared/usercontent";

const TICKET_SECONDS = 15 * 60;

export interface SessionLogs {
	sessionLog(sessionId: string): SessionLogClient;
	deleteSessionLog(sessionId: string): Promise<void>;
}

/** Sessions' logs on the realtime service, written and deleted with a ticket signed for each request: a write ticket cannot delete. */
export function realtimeSessionLogs(config: {
	realtimeUrl: string;
	secret: string;
	fetch?: typeof fetch;
}): SessionLogs {
	const ticket = (sessionId: string, scope: AgentSessionTicketScope) =>
		signAgentSessionTicket(config.secret, {
			sessionId,
			scope,
			exp: Math.floor(Date.now() / 1000) + TICKET_SECONDS,
		});
	return {
		sessionLog: (sessionId) =>
			httpSessionLog({
				baseUrl: config.realtimeUrl,
				sessionId,
				writeTicket: () => ticket(sessionId, "write"),
				fetch: config.fetch,
			}),
		async deleteSessionLog(sessionId) {
			const response = await (config.fetch ?? fetch)(
				`${config.realtimeUrl.replace(/\/+$/, "")}/v2/agent-runtime/sessions/${encodeURIComponent(sessionId)}`,
				{
					method: "DELETE",
					headers: {
						Authorization: `Bearer ${await ticket(sessionId, "delete")}`,
					},
				},
			);
			if (!response.ok) {
				throw new Error(
					`The realtime service did not delete session ${sessionId}: ${response.status}`,
				);
			}
		},
	};
}

/** Sessions' logs in this process, as the realtime service keeps them: the first append of a step key or a message id wins, and a deleted log stays gone. */
export function memorySessionLogs(): SessionLogs {
	const logs = new Map<
		string,
		{
			rows: TranscriptRow[];
			keys: Set<string>;
			inbox: { id: string; text: string; read: boolean }[];
		}
	>();
	const deleted = new Set<string>();
	const of = (sessionId: string) => {
		if (deleted.has(sessionId)) throw new SessionLogGone(sessionId);
		let log = logs.get(sessionId);
		if (!log) {
			log = { rows: [], keys: new Set(), inbox: [] };
			logs.set(sessionId, log);
		}
		return log;
	};
	return {
		sessionLog: (sessionId) => ({
			read: async () => of(sessionId).rows.map((row) => ({ ...row })),
			readTurn: async (turnId) =>
				of(sessionId).rows.filter((row) =>
					row.stepKey.startsWith(`${turnId}:`),
				),
			readStep: async (stepKey) =>
				of(sessionId).rows.filter((row) => row.stepKey === stepKey),
			async append(input: AppendInput) {
				const log = of(sessionId);
				if (log.keys.has(input.stepKey)) return { duplicate: true };
				log.keys.add(input.stepKey);
				for (const entry of input.transcript ?? [])
					log.rows.push({
						seq: log.rows.length + 1,
						stepKey: input.stepKey,
						entry,
					});
				return { duplicate: false };
			},
			async sendMessage(message) {
				const log = of(sessionId);
				if (log.inbox.some((m) => m.id === message.messageId))
					return { duplicate: true };
				log.inbox.push({
					id: message.messageId,
					text: message.text,
					read: false,
				});
				return { duplicate: false };
			},
			unread: async () =>
				of(sessionId)
					.inbox.filter((m) => !m.read)
					.map(({ id, text }) => ({ id, text })),
			async markRead(ids) {
				for (const message of of(sessionId).inbox)
					if (ids.includes(message.id)) message.read = true;
			},
		}),
		deleteSessionLog: async (sessionId) => {
			logs.delete(sessionId);
			deleted.add(sessionId);
		},
	};
}
