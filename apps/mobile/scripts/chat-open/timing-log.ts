export interface TimingLine {
	label: string;
	at: number;
}

export interface Read {
	name: string;
	wake: boolean;
	sentAt: number;
	endAt: number | null;
	status: number | null;
	chars: number;
	failed: string | null;
}

export interface ReadTotals {
	count: number;
	refused: number;
	chars: number;
	/** From the first of these reads sent to the last one answered. */
	spanMs: number;
}

export interface ChatOpen {
	pressedAt: number;
	/** Milliseconds after the press; null when the log never reaches it. */
	storedParsed: number | null;
	addressKnown: number | null;
	firstRows: number | null;
	firstRowsFrom: string | null;
	/** Answers that carried any of the chat before its first rows, and their size. */
	answersBeforeRows: number;
	charsBeforeRows: number;
	boxAnswers: number | null;
	seedReady: number | null;
	streamOpen: number | null;
	canPrompt: number | null;
	wakeMs: number | null;
	storedReads: ReadTotals;
	hostReads: ReadTotals;
	waits: { owner: string; ms: number; at: number }[];
	reads: Read[];
}

const LINE = /\[chat-timing\] (.*?) at=(\d+)(?: \+-?\d+ms)?\s*$/;
const READ =
	/^read #(\d+) (\S+?)( wake)? (sent|headers|body|failed)(?: (.*))?$/;
const CHAT_READ =
	/^(chatHistory\.(events|newestOfWorkspace)|getSession|getOutline|getItems)$/;
const API_READ = /^(chatHistory|cloudWorkspace|environment)\./;

export function timingLines(log: string): TimingLine[] {
	return log.split("\n").flatMap((line) => {
		const match = line.match(LINE);
		return match ? [{ label: match[1] ?? "", at: Number(match[2]) }] : [];
	});
}

function readsOf(lines: readonly TimingLine[]): Read[] {
	const reads = new Map<string, Read>();
	for (const { label, at } of lines) {
		const match = label.match(READ);
		if (!match) continue;
		const [, id = "", name = "", wake, step, detail = ""] = match;
		if (step === "sent") {
			reads.set(id, {
				name,
				wake: Boolean(wake),
				sentAt: at,
				endAt: null,
				status: null,
				chars: 0,
				failed: null,
			});
			continue;
		}
		const read = reads.get(id);
		if (!read) continue;
		if (step === "headers")
			read.status = Number(detail.match(/status=(\d+)/)?.[1]);
		if (step === "body") {
			read.chars = Number(detail.match(/chars=(\d+)/)?.[1]);
			read.endAt = at;
		}
		if (step === "failed") {
			read.failed = detail;
			read.endAt = at;
		}
	}
	return [...reads.values()];
}

function totals(reads: readonly Read[]): ReadTotals {
	const ends = reads.flatMap((read) => (read.endAt ? [read.endAt] : []));
	return {
		count: reads.length,
		refused: reads.filter(
			(read) => read.failed !== null || (read.status ?? 0) >= 400,
		).length,
		chars: reads.reduce((sum, read) => sum + read.chars, 0),
		spanMs: ends.length
			? Math.max(...ends) - Math.min(...reads.map((read) => read.sentAt))
			: 0,
	};
}

/** The last chat open in the log, or null when no workspace screen opened. */
export function chatOpenFrom(log: string): ChatOpen | null {
	const all = timingLines(log);
	const screen = all.findLast((line) =>
		line.label.startsWith("screen opened="),
	);
	const pressedAt = Number(screen?.label.match(/opened=(\d+)/)?.[1]);
	if (!pressedAt) return null;
	const lines = all.filter((line) => line.at >= pressedAt);
	const after = (matches: (label: string) => boolean): number | null => {
		const line = lines.find((entry) => matches(entry.label));
		return line ? line.at - pressedAt : null;
	};
	const gate = (...states: string[]) =>
		after(
			(label) =>
				label.startsWith("send gate ") &&
				states.every((state) => label.includes(` ${state} `)),
		);
	const reads = readsOf(lines);
	const wake = reads.find((read) => read.wake && read.status === 200);
	const drawn = lines.find((line) =>
		/^rows \S+ rows=[1-9]\d* drawn$/.test(line.label),
	);
	const early = reads.filter(
		(read) =>
			drawn &&
			CHAT_READ.test(read.name) &&
			read.status === 200 &&
			read.endAt !== null &&
			read.endAt <= drawn.at,
	);
	return {
		pressedAt,
		storedParsed: after((label) => label.startsWith("events parsed items=")),
		addressKnown: after((label) => label.startsWith("send gate ")),
		firstRows: drawn ? drawn.at - pressedAt : null,
		firstRowsFrom: drawn?.label.split(" ")[1] ?? null,
		answersBeforeRows: early.length,
		charsBeforeRows: early.reduce((sum, read) => sum + read.chars, 0),
		boxAnswers: gate("hostReady=true"),
		seedReady: gate("status=ready"),
		streamOpen: gate("status=ready", "conn=open"),
		canPrompt: gate("status=ready", "hostReady=true", "held=false"),
		wakeMs: wake?.endAt ? wake.endAt - wake.sentAt : null,
		storedReads: totals(
			reads.filter((read) => read.name.startsWith("chatHistory.")),
		),
		hostReads: totals(reads.filter((read) => !API_READ.test(read.name))),
		waits: lines.flatMap(({ label, at }) => {
			const match = label.match(/^wait over (\S+) ms=(\d+)$/);
			return match
				? [{ owner: match[1] ?? "", ms: Number(match[2]), at: at - pressedAt }]
				: [];
		}),
		reads,
	};
}
