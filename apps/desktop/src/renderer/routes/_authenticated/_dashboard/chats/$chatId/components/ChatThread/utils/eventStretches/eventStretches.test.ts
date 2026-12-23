import { describe, expect, test } from "bun:test";
import type {
	EventStatus,
	Message,
	ThreadItem,
	ThreadStatus,
} from "@superset/chats-core";
import { eventCounts, foldEventStretches } from "./eventStretches";

const at = (minute: number) =>
	`2026-10-10T09:${String(minute).padStart(2, "0")}:00.000Z`;

const event = (
	id: string,
	minute: number,
	fields: {
		devId?: string;
		status?: EventStatus;
	} = {},
): Message => ({
	id,
	chatId: "g1",
	authorId: null,
	authorDevId: fields.devId ?? "d1",
	text: id,
	at: at(minute),
	event: {
		automationId: "a1",
		automationName: "Triage",
		source: "linear",
		title: id,
		url: null,
		at: at(minute),
	},
	...(fields.status ? { eventStatus: fields.status } : {}),
});

const said = (id: string, minute: number, authorDevId?: string): Message => ({
	id,
	chatId: "g1",
	authorId: authorDevId ? null : "u1",
	...(authorDevId ? { authorDevId } : {}),
	text: id,
	at: at(minute),
});

const row = (message: Message, first = true, last = true): ThreadItem => ({
	kind: "message",
	key: message.id,
	message,
	first,
	last,
});

const shape = (items: ThreadItem[]) =>
	foldEventStretches(items).map((r) =>
		r.kind === "eventStretch"
			? `stretch:${r.events.map((e) => e.id).join(",")}`
			: r.kind === "message"
				? r.message.id
				: r.kind,
	);

describe("foldEventStretches", () => {
	test("events of one Dev in a row fold into one stretch, and so does a lone event", () => {
		expect(
			shape([
				row(event("e1", 1)),
				row(event("e2", 2)),
				row(event("e3", 3)),
				row(said("hi", 4)),
				row(event("e4", 5)),
			]),
		).toEqual(["stretch:e1,e2,e3", "hi", "stretch:e4"]);
	});

	test("another message or another Dev's event ends a stretch", () => {
		expect(
			shape([
				row(event("e1", 1)),
				row(event("e2", 2)),
				row(event("x1", 3, { devId: "d2" })),
				row(event("x2", 4, { devId: "d2" })),
				row(said("reply", 5, "d2")),
				row(event("x3", 6, { devId: "d2" })),
			]),
		).toEqual(["stretch:e1,e2", "stretch:x1,x2", "reply", "stretch:x3"]);
	});

	test("a time line inside a stretch folds in with it; a new day ends it", () => {
		expect(
			shape([
				row(event("e1", 1)),
				{ kind: "time", key: "t", at: at(2) },
				row(event("e2", 2)),
				{ kind: "day", key: "d", date: "2026-10-11", at: at(3) },
				row(event("e3", 3)),
				row(event("e4", 4)),
			]),
		).toEqual(["stretch:e1,e2", "day", "stretch:e3,e4"]);
	});

	test("the Dev's messages around events and trigger notes open and end their own runs", () => {
		const note: Message = {
			...said("note", 4, "d1"),
			automationChange: {
				automationId: "a1",
				name: "Triage",
				action: "created",
				triggers: [],
				labels: {},
			},
		};
		const rows = foldEventStretches([
			row(said("before", 1, "d1"), true, false),
			row(event("e1", 2), false, false),
			row(said("between", 3, "d1"), false, false),
			row(note, false, false),
			row(said("after", 5, "d1"), false, false),
			row(said("last", 6, "d1"), false, true),
		]);
		expect(
			rows.flatMap((r) =>
				r.kind === "message" ? [[r.message.id, r.first, r.last]] : [],
			),
		).toEqual([
			["before", true, true],
			["between", true, true],
			["note", false, false],
			["after", true, false],
			["last", false, true],
		]);
	});
});

describe("eventCounts", () => {
	test("an event that needed nothing is handled; one the chat was told about is only in the total", () => {
		expect(
			eventCounts([
				event("e1", 1, { status: "did" }),
				event("e2", 2, { status: "told" }),
				event("e3", 3, { status: "skipped" }),
				event("e4", 4, { status: "failed" }),
				event("e5", 5),
			]),
		).toEqual({
			total: 5,
			handled: 2,
			working: 1,
			waiting: 0,
			failed: 1,
		});
	});

	test("an open event is counted by what its thread waits for; one that needs a person, or stopped, is only in the total", () => {
		const statuses: Record<string, ThreadStatus> = {
			e1: "running",
			e2: "waiting",
			e3: "needsYou",
			e5: "done",
		};
		expect(
			eventCounts(
				[1, 2, 3, 4, 5].map((n) => event(`e${n}`, n)),
				({ id }) => statuses[id] ?? null,
			),
		).toEqual({ total: 5, handled: 0, working: 2, waiting: 1, failed: 0 });
	});
});
