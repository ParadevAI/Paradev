import {
	type AppendInput,
	httpSessionLog,
	type SessionLog,
	type TranscriptRow,
} from "@superset/dev-runtime/sessionLog";
import { signAgentSessionTicket } from "@superset/shared/usercontent";

const TICKET_SECONDS = 15 * 60;

/** A session's log on the realtime service, written with a ticket signed for each request. */
export function realtimeSessionLogs(config: {
	realtimeUrl: string;
	secret: string;
}) {
	return (sessionId: string): SessionLog =>
		httpSessionLog({
			baseUrl: config.realtimeUrl,
			sessionId,
			writeTicket: () =>
				signAgentSessionTicket(config.secret, {
					sessionId,
					scope: "write",
					exp: Math.floor(Date.now() / 1000) + TICKET_SECONDS,
				}),
		});
}

/** Sessions' logs in this process, as the realtime service keeps them: the first append of a step key wins. */
export function memorySessionLogs() {
	const logs = new Map<string, { rows: TranscriptRow[]; keys: Set<string> }>();
	const of = (sessionId: string) => {
		let log = logs.get(sessionId);
		if (!log) {
			log = { rows: [], keys: new Set() };
			logs.set(sessionId, log);
		}
		return log;
	};
	return (sessionId: string): SessionLog => ({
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
	});
}
