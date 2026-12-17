import type { SessionLog, TranscriptRow } from "../../../sessionLog/index.ts";

/** A session's log in memory, with the same once-per-step-key rule as the database's. */
export function memoryLog() {
	const rows: TranscriptRow[] = [];
	const keys = new Set<string>();
	const log: SessionLog = {
		read: async () => rows.map((row) => ({ ...row })),
		async append(input) {
			if (keys.has(input.stepKey)) return { duplicate: true };
			keys.add(input.stepKey);
			for (const entry of input.transcript ?? [])
				rows.push({ seq: rows.length + 1, stepKey: input.stepKey, entry });
			return { duplicate: false };
		},
	};
	return { log, rows };
}
