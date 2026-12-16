/** An ACP session update: the log keeps it and makes the chat-v3 events readers follow from it. */
export type AcpUpdate = { sessionUpdate: string } & Record<string, unknown>;

export interface TurnEnd {
	id: string;
	status: "running" | "completed" | "failed" | "interrupted";
	startedAtMs: number;
	completedAtMs?: number;
	error?: { message: string };
}

/** One step's writes. The log keeps the first append of a step key and drops any later one. */
export interface AppendInput {
	stepKey: string;
	turnId: string;
	turnStart?: { startedAtMs: number };
	acp?: AcpUpdate[];
	/** pi session entries, which the model's next request is built from. */
	transcript?: unknown[];
	turnEnd?: TurnEnd;
}

export interface TranscriptRow {
	seq: number;
	stepKey: string;
	entry: unknown;
}

/** One session's log on the realtime service, the store the Temporal agents write too. */
export interface SessionLog {
	/** Every transcript entry of the session, oldest first. */
	read(): Promise<TranscriptRow[]>;
	append(input: AppendInput): Promise<{ duplicate: boolean }>;
}

/** The step key of one append: `${turnId}:${step}:${attempt}:${batch}`. */
export const stepKey = (key: {
	turnId: string;
	step: number;
	attempt: number;
	batch: number;
}) => `${key.turnId}:${key.step}:${key.attempt}:${key.batch}`;

/** The realtime service's `/v2/agent-runtime/sessions/<id>` routes, with a write ticket for the session. */
export function httpSessionLog(options: {
	baseUrl: string;
	sessionId: string;
	/** Asked on each request, so a long step can use a fresh ticket. */
	writeTicket: () => Promise<string>;
	fetch?: typeof fetch;
}): SessionLog {
	const fetcher = options.fetch ?? fetch;
	const base = `${options.baseUrl.replace(/\/+$/, "")}/v2/agent-runtime/sessions/${encodeURIComponent(options.sessionId)}`;
	const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
		const response = await fetcher(`${base}/${path}`, {
			...init,
			headers: {
				Authorization: `Bearer ${await options.writeTicket()}`,
				...(init?.headers ?? {}),
			},
		});
		if (!response.ok) {
			throw new Error(
				`Session log ${path} failed: ${response.status} ${await response.text()}`,
			);
		}
		return (await response.json()) as T;
	};
	return {
		async read() {
			const rows: TranscriptRow[] = [];
			for (;;) {
				const after = rows.at(-1)?.seq ?? 0;
				const page = await request<{ entries: TranscriptRow[] }>(
					`transcript?after=${after}`,
				);
				if (page.entries.length === 0) return rows;
				rows.push(...page.entries);
			}
		},
		append: (input) =>
			request("append", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(input),
			}),
	};
}
