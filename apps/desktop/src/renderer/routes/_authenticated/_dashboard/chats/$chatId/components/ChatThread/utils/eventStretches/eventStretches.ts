import type { Message, ThreadItem, ThreadStatus } from "@superset/chats-core";

export interface EventCounts {
	total: number;
	handled: number;
	/** Still being worked on. */
	working: number;
	/** Its thread starts when another finishes. */
	waiting: number;
	failed: number;
}

export interface EventStretch {
	kind: "eventStretch";
	key: string;
	devId: string;
	events: Message[];
}

export type ThreadRow = ThreadItem | EventStretch;

type MessageItem = Extract<ThreadItem, { kind: "message" }>;

const isEvent = (item: ThreadItem | undefined): item is MessageItem =>
	item?.kind === "message" && !!item.message.event;

/**
 * An event the Dev told the chat about is only in the total: the Dev's own message says the rest. So is one whose
 * thread waits for a person, or has nothing at work any more.
 */
export function eventCounts(
	events: Message[],
	threadStatusOf: (event: Message) => ThreadStatus | null = () => null,
): EventCounts {
	const count = (...statuses: Message["eventStatus"][]) =>
		events.filter(({ eventStatus }) => statuses.includes(eventStatus)).length;
	const open = events
		.filter(({ eventStatus }) => !eventStatus)
		.map(threadStatusOf);
	const waiting = open.filter((status) => status === "waiting").length;
	const working = open.filter(
		(status) => status === null || status === "running",
	).length;
	return {
		total: events.length,
		handled: count("did", "skipped"),
		working,
		waiting,
		failed: count("failed"),
	};
}

/** A note in the middle of the thread, so no bubble's run goes through it. */
const isCentred = (row: ThreadRow | undefined) =>
	row?.kind === "eventStretch" ||
	(row?.kind === "message" && !!row.message.automationChange);

/**
 * Folds each run of event messages from one Dev into one stretch. A time line between two of its events folds in with
 * them; a new day, another message or another Dev's event ends it. The Dev's messages around a stretch, or around the
 * note of a trigger change, open and end their own runs of bubbles.
 */
export function foldEventStretches(items: ThreadItem[]): ThreadRow[] {
	const rows: ThreadRow[] = [];
	let i = 0;
	for (let item = items[i]; item; item = items[i]) {
		if (!isEvent(item)) {
			rows.push(item);
			i += 1;
			continue;
		}
		const devId = item.message.authorDevId;
		const events = [item.message];
		let end = i + 1;
		let next = end;
		while (next < items.length) {
			while (items[next]?.kind === "time") next += 1;
			const candidate = items[next];
			if (!isEvent(candidate) || candidate.message.authorDevId !== devId) break;
			events.push(candidate.message);
			next += 1;
			end = next;
		}
		rows.push({
			kind: "eventStretch",
			key: `events-${item.key}`,
			devId: devId ?? "",
			events,
		});
		i = end;
	}
	return rows.map((row, index) =>
		row.kind === "message"
			? {
					...row,
					first: row.first || isCentred(rows[index - 1]),
					last: row.last || isCentred(rows[index + 1]),
				}
			: row,
	);
}
