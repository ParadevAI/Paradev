import {
	type AppendInput,
	httpSessionLog,
	type SessionLog,
	type TranscriptRow,
} from "@superset/dev-runtime/sessionLog";
import { signAgentSessionTicket } from "@superset/shared/usercontent";

const TICKET_SECONDS = 15 * 60;

export interface SessionLogs {
	sessionLog(sessionId: string): SessionLog;
	deleteSessionLog(sessionId: string): Promise<void>;
}

/** Sessions' logs on the realtime service, written and deleted with a ticket signed for each request. */
export function realtimeSessionLogs(config: {
	realtimeUrl: string;
	secret: string;
	fetch?: typeof fetch;
}): SessionLogs {
	const writeTicket = (sessionId: string) => () =>
		signAgentSessionTicket(config.secret, {
			sessionId,
			scope: "write",
			exp: Math.floor(Date.now() / 1000) + TICKET_SECONDS,
		});
	return {
		sessionLog: (sessionId) =>
			httpSessionLog({
				baseUrl: config.realtimeUrl,
				sessionId,
				writeTicket: writeTicket(sessionId),
				fetch: config.fetch,
			}),
		async deleteSessionLog(sessionId) {
			const response = await (config.fetch ?? fetch)(
				`${config.realtimeUrl.replace(/\/+$/, "")}/v2/agent-runtime/sessions/${encodeURIComponent(sessionId)}`,
				{
					method: "DELETE",
					headers: {
						Authorization: `Bearer ${await writeTicket(sessionId)()}`,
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

/** Sessions' logs in this process, as the realtime service keeps them: the first append of a step key wins. */
export function memorySessionLogs(): SessionLogs {
	const logs = new Map<string, { rows: TranscriptRow[]; keys: Set<string> }>();
	const of = (sessionId: string) => {
		let log = logs.get(sessionId);
		if (!log) {
			log = { rows: [], keys: new Set() };
			logs.set(sessionId, log);
		}
		return log;
	};
	return {
		sessionLog: (sessionId) => ({
			read: async () => of(sessionId).rows.map((row) => ({ ...row })),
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
		}),
		deleteSessionLog: async (sessionId) => {
			logs.delete(sessionId);
		},
	};
}
