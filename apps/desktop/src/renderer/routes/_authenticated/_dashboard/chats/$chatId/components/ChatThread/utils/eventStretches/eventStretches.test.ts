import { describe, expect, test } from "bun:test";
import type { EventStatus, Message, ThreadItem } from "@superset/chats-core";
import { eventCounts, foldEventStretches } from "./eventStretches";

const at = (minute: number) =>
	`2026-10-10T09:${String(minute).padStart(2, "0")}:00.000Z`;

const event = (
	id: string,
	minute: number,
	fields: {
		devId?: string;
		source?: string;
		status?: EventStatus;
		title?: string;
	} = {},
): Message => ({
	id,
	chatId: "g1",
	authorId: null,
	authorDevId: fields.devId ?? "d1",
	text: fields.title ?? id,
	at: at(minute),
	event: {
		automationId: "a1",
		automationName: "Triage",
		source: fields.source ?? "linear",
		title: fields.title ?? id,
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
	test("two or more events of one Dev in a row fold into one stretch; a lone event stays a message", () => {
		expect(
			shape([
				row(event("e1", 1)),
				row(event("e2", 2)),
				row(event("e3", 3)),
				row(said("hi", 4)),
				row(event("e4", 5)),
			]),
		).toEqual(["stretch:e1,e2,e3", "hi", "e4"]);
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
		).toEqual(["stretch:e1,e2", "stretch:x1,x2", "reply", "x3"]);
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

	test("the Dev's messages around events open and end their own runs", () => {
		const rows = foldEventStretches([
			row(said("before", 1, "d1"), true, false),
			row(event("e1", 2), false, false),
			row(said("after", 3, "d1"), false, true),
		]);
		expect(
			rows.map((r) => (r.kind === "message" ? [r.first, r.last] : r.kind)),
		).toEqual([
			[true, true],
			[true, true],
			[true, true],
		]);
	});
});

describe("eventCounts", () => {
	test("counts by source, most first, and by what the Dev did", () => {
		const counts = eventCounts([
			event("e1", 1, { source: "sentry", status: "did" }),
			event("e2", 2, {
				source: "linear",
				status: "told",
				title: "Checkout fails for EU cards",
			}),
			event("e3", 3, { source: "linear", status: "skipped" }),
			event("e4", 4, { source: "linear", status: "failed" }),
			event("e5", 5, { source: "sentry" }),
			event("e6", 6, { source: "linear", status: "skipped" }),
		]);
		expect(counts).toEqual({
			total: 6,
			bySource: [
				{ source: "linear", count: 4 },
				{ source: "sentry", count: 2 },
			],
			told: [expect.objectContaining({ id: "e2" })],
			did: 1,
			skipped: 2,
			failed: 1,
			working: 1,
			from: at(1),
			to: at(6),
		});
	});
});
