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

/** A message sent to a session from outside its steps, such as the Dev's message to its helper. */
export interface SessionMessage {
	messageId: string;
	text: string;
}

/** The log with what reaches it from outside a step: messages, kept once per id until a step reads them. */
export interface SessionLogClient extends SessionLog {
	sendMessage(message: SessionMessage): Promise<{ duplicate: boolean }>;
	/** The messages no step has read yet, oldest first. */
	unread(): Promise<{ id: string; text: string }[]>;
	markRead(messageIds: string[]): Promise<void>;
	/** The entries one append wrote. */
	readStep(stepKey: string): Promise<TranscriptRow[]>;
	/** The entries one turn's steps wrote, oldest first. */
	readTurn(turnId: string): Promise<TranscriptRow[]>;
}

/** The session's log was deleted, with its Dev or chat or by hand: nothing is read from it or written to it again. */
export class SessionLogGone extends Error {
	constructor(readonly sessionId: string) {
		super(`The log of session ${sessionId} was deleted`);
	}
}

/** The step key of a rolled-over session's first entry: the note the session before it left. */
export const HANDOVER_KEY = "handover";

/** A pi entry that is not in the model's context: the first turn puts the note in its input. */
export const handoverEntry = (note: string, at: Date) => ({
	type: "custom",
	customType: "handover",
	id: crypto.randomUUID(),
	parentId: null,
	timestamp: at.toISOString(),
	data: { note },
});

export function handoverNoteOf(rows: TranscriptRow[]): string | null {
	const row = rows.find((r) => r.stepKey === HANDOVER_KEY);
	const note = (row?.entry as { data?: { note?: unknown } } | undefined)?.data
		?.note;
	return typeof note === "string" ? note : null;
}

const isUserMessage = (row: TranscriptRow) => {
	const { type, message } = row.entry as {
		type?: string;
		message?: { role?: string };
	};
	return type === "message" && message?.role === "user";
};

/** The model has read no turn's input in the session yet. A step that stopped early leaves only its settings here. */
export const isFresh = (rows: TranscriptRow[]) => !rows.some(isUserMessage);

/** Whether the turn's input, or one step's, is in the log: a retry then goes on from it, else it sends it again. */
export const hasInput = (
	rows: TranscriptRow[],
	turnId: string,
	step?: number,
) =>
	rows.some(
		(row) =>
			row.stepKey.startsWith(
				step === undefined ? `${turnId}:` : `${turnId}:${step}:`,
			) && isUserMessage(row),
	);

/** What the turn's steps were given to read so far: its input, and the messages that reached it while it ran. */
export const inputsOf = (rows: TranscriptRow[], turnId: string): string[] =>
	rows
		.filter((row) => row.stepKey.startsWith(`${turnId}:`) && isUserMessage(row))
		.map((row) => {
			const { content } = (
				row.entry as {
					message: { content: string | { type: string; text?: string }[] };
				}
			).message;
			return typeof content === "string"
				? content
				: content.map((part) => part.text ?? "").join("");
		});

export const stepKey = (key: {
	turnId: string;
	step: number;
	attempt: number;
	batch: number;
}) => `${key.turnId}:${key.step}:${key.attempt}:${key.batch}`;

export function httpSessionLog(options: {
	baseUrl: string;
	sessionId: string;
	/** Asked on each request, so a long step can use a fresh ticket. */
	writeTicket: () => Promise<string>;
	fetch?: typeof fetch;
}): SessionLogClient {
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
		if (response.status === 410) throw new SessionLogGone(options.sessionId);
		if (!response.ok) {
			throw new Error(
				`Session log ${path} failed: ${response.status} ${await response.text()}`,
			);
		}
		return (await response.json()) as T;
	};
	const post = (body: unknown) =>
		request<{ duplicate: boolean }>("append", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		});
	const readPages = async (only = "") => {
		const rows: TranscriptRow[] = [];
		for (;;) {
			const after = rows.at(-1)?.seq ?? 0;
			const page = await request<{ entries: TranscriptRow[] }>(
				`transcript?after=${after}${only}`,
			);
			if (page.entries.length === 0) return rows;
			rows.push(...page.entries);
		}
	};
	return {
		read: () => readPages(),
		readTurn: (turnId) => readPages(`&turnId=${encodeURIComponent(turnId)}`),
		append: (input) => post(input),
		sendMessage: (message) => post({ kind: "message", ...message }),
		async markRead(messageIds) {
			if (messageIds.length > 0) await post({ kind: "read", messageIds });
		},
		async unread() {
			const { messages } = await request<{
				messages: { id: string; text: string }[];
			}>("inbox");
			return messages;
		},
		async readStep(stepKey) {
			const { entries } = await request<{ entries: TranscriptRow[] }>(
				`transcript?stepKey=${encodeURIComponent(stepKey)}`,
			);
			return entries;
		},
	};
}
