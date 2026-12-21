import type { Message, ThreadItem } from "@superset/chats-core";

export interface EventCounts {
	total: number;
	/** How many came from each source, most first. */
	bySource: { source: string; count: number }[];
	/** The events the Dev told the chat about: each needs a person. */
	told: Message[];
	did: number;
	skipped: number;
	failed: number;
	/** Still being worked on. */
	working: number;
	/** ISO times of the first and the last event. */
	from: string;
	to: string;
}

/** A run of event messages from one Dev with no other message between them, shown as one summary. */
export interface EventStretch {
	kind: "eventStretch";
	key: string;
	devId: string;
	events: Message[];
	counts: EventCounts;
}

export type ThreadRow = ThreadItem | EventStretch;

type MessageItem = Extract<ThreadItem, { kind: "message" }>;

const isEvent = (item: ThreadItem | undefined): item is MessageItem =>
	item?.kind === "message" && !!item.message.event;

export function eventCounts(events: Message[]): EventCounts {
	const bySource = new Map<string, number>();
	const counts = {
		told: [] as Message[],
		did: 0,
		skipped: 0,
		failed: 0,
		working: 0,
	};
	for (const message of events) {
		const source = message.event?.source ?? "";
		bySource.set(source, (bySource.get(source) ?? 0) + 1);
		const status = message.eventStatus;
		if (status === "told") counts.told.push(message);
		else if (status) counts[status] += 1;
		else counts.working += 1;
	}
	return {
		total: events.length,
		bySource: [...bySource]
			.map(([source, count]) => ({ source, count }))
			.sort((a, b) => b.count - a.count),
		...counts,
		from: events[0]?.at ?? "",
		to: events.at(-1)?.at ?? "",
	};
}

/**
 * Folds each run of two or more event messages from one Dev into one stretch. A time line between two of its events
 * folds in with them; a new day, another message or another Dev's event ends it. An event is never part of a run of
 * bubbles, so the Dev's messages around it open and end their own.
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
		rows.push(
			events.length > 1
				? {
						kind: "eventStretch",
						key: `events-${item.key}`,
						devId: devId ?? "",
						events,
						counts: eventCounts(events),
					}
				: { ...item, first: true, last: true },
		);
		i = end;
	}
	return rows.map((row, index) => {
		if (row.kind !== "message") return row;
		const before = rows[index - 1];
		const after = rows[index + 1];
		const eventBefore = before?.kind === "eventStretch" || isEvent(before);
		const eventAfter = after?.kind === "eventStretch" || isEvent(after);
		return eventBefore || eventAfter
			? {
					...row,
					first: row.first || eventBefore,
					last: row.last || eventAfter,
				}
			: row;
	});
}
