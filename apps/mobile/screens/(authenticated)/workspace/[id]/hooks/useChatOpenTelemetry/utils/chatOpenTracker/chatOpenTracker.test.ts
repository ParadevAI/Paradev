import { expect, test } from "bun:test";
import type { LoadClock } from "../../../useLoadClock";
import {
	type ChatOpenEvent,
	type ChatOpenScreen,
	createChatOpenTracker,
} from "./chatOpenTracker";

const cloudChat: ChatOpenScreen = {
	sessionId: "a",
	kind: "chat",
	listed: true,
	creating: false,
	home: "cloud",
	cloudStatus: "asleep",
	boxAnswered: false,
};
const drawn = { rowsSource: "live", rowsDrawn: true, items: 12 } as const;
const promptable = {
	seedReady: true,
	streamOpen: true,
	promptsHeld: false,
	stopped: false,
} as const;

const pressed: LoadClock = {
	key: "a",
	at: 0,
	mark: 1_000,
	startedFrom: "press",
};
const switched: LoadClock = {
	key: "b",
	at: 0,
	mark: 3_000,
	startedFrom: "switch",
};

function track() {
	const events: ChatOpenEvent[] = [];
	const tracker = createChatOpenTracker((event) => events.push(event));
	return { tracker, events };
}

test("an open sends one event, once it shows its rows and takes a prompt", () => {
	const { tracker, events } = track();
	tracker.screen(pressed, cloudChat, 1_050);
	tracker.report(
		pressed,
		{ rowsSource: "stored", items: 10, storedItems: 10 },
		1_100,
	);
	tracker.report(pressed, { rowsDrawn: true }, 1_300);
	tracker.report(pressed, { loadAttempts: 1 }, 1_350);
	tracker.screen(
		pressed,
		{ ...cloudChat, cloudStatus: "awake", boxAnswered: true },
		7_000,
	);
	tracker.report(pressed, { loadAttempts: 2 }, 7_000);
	tracker.report(
		pressed,
		{ rowsSource: "live", items: 12, loadAttempts: 2, seedReady: true },
		7_400,
	);
	tracker.report(pressed, { streamOpen: true, promptsHeld: true }, 7_600);
	expect(events).toEqual([]);
	tracker.report(pressed, { promptsHeld: false, stopped: false }, 7_900);
	tracker.report(pressed, { items: 13 }, 8_000);
	tracker.leave("closed", 9_000);
	expect(events).toEqual([
		{
			home: "cloud",
			cloud_status_at_open: "asleep",
			started_from: "press",
			chat_known: true,
			first_rows_ms: 300,
			first_rows_source: "stored",
			box_answered_ms: 6_000,
			seed_ready_ms: 6_400,
			stream_open_ms: 6_600,
			prompt_ready_ms: 6_900,
			duration_ms: 6_900,
			left_early: false,
			left_by: null,
			chat_stopped: false,
			auto_resumed: false,
			session_replaced: false,
			seed_attempts: 2,
			item_count: 12,
			stored_item_count: 10,
		},
	]);
});

test("a user who leaves first sends what the open reached, once", () => {
	const { tracker, events } = track();
	tracker.screen(pressed, cloudChat, 1_050);
	tracker.report(pressed, { rowsSource: "stored", rowsDrawn: true }, 1_300);
	tracker.leave("background", 5_000);
	tracker.report(pressed, { ...drawn, ...promptable }, 9_000);
	tracker.leave("closed", 9_500);
	expect(events).toHaveLength(1);
	expect(events[0]).toMatchObject({
		left_early: true,
		left_by: "background",
		first_rows_ms: 300,
		prompt_ready_ms: null,
		duration_ms: 4_000,
	});
});

test("a session replacement stays in the same open", () => {
	const { tracker, events } = track();
	tracker.screen(pressed, cloudChat, 1_050);
	tracker.report(
		pressed,
		{ ...drawn, ...promptable, promptsHeld: true },
		1_300,
	);
	tracker.report(pressed, { resumed: true }, 1_400);
	tracker.screen(
		pressed,
		{ ...cloudChat, sessionId: "b", listed: false },
		4_000,
	);
	tracker.report(pressed, { promptsHeld: false }, 5_000);
	tracker.leave("closed", 6_000);
	expect(events).toHaveLength(1);
	expect(events[0]).toMatchObject({
		left_early: false,
		auto_resumed: true,
		session_replaced: true,
		prompt_ready_ms: 4_000,
	});
});

test("a switch to another chat ends one open and times the next from the switch", () => {
	const { tracker, events } = track();
	tracker.screen(pressed, cloudChat, 1_050);
	tracker.screen(switched, { ...cloudChat, sessionId: "b" }, 3_000);
	tracker.report(switched, { ...drawn, ...promptable }, 3_200);
	expect(events).toHaveLength(2);
	expect(events[0]).toMatchObject({ left_by: "switched", duration_ms: 2_000 });
	expect(events[1]).toMatchObject({
		started_from: "switch",
		first_rows_ms: 200,
		left_early: false,
	});
});

test("a remembered session that is gone hands its open to the chat shown instead", () => {
	const { tracker, events } = track();
	tracker.screen(pressed, { ...cloudChat, listed: false }, 1_050);
	tracker.screen(switched, { ...cloudChat, sessionId: "b" }, 3_000);
	tracker.report(switched, { ...drawn, ...promptable }, 3_200);
	expect(events).toHaveLength(1);
	expect(events[0]).toMatchObject({
		started_from: "press",
		first_rows_ms: 2_200,
		session_replaced: false,
	});
});

test("a report counts for the chat it was made in, before or after the screen changes", () => {
	const { tracker, events } = track();
	tracker.screen(pressed, cloudChat, 1_050);
	tracker.report(switched, { ...drawn, streamOpen: true }, 3_000);
	tracker.screen(switched, { ...cloudChat, sessionId: "b" }, 3_001);
	tracker.report(pressed, { ...promptable, resumed: true }, 3_100);
	expect(events).toHaveLength(1);
	tracker.leave("closed", 3_500);
	expect(events[1]).toMatchObject({
		first_rows_ms: 0,
		seed_ready_ms: null,
		auto_resumed: false,
		left_by: "closed",
	});
});

test("Resume on a stopped chat is an open of its own, timed from the press", () => {
	const { tracker, events } = track();
	tracker.screen(pressed, cloudChat, 1_050);
	tracker.report(
		pressed,
		{ ...drawn, ...promptable, stopped: true, rowsSource: "device" },
		2_000,
	);
	expect(events).toHaveLength(1);
	tracker.report(pressed, { resumed: true }, 10_000);
	tracker.report(pressed, { promptsHeld: true, stopped: false }, 10_010);
	tracker.screen(pressed, { ...cloudChat, sessionId: "b" }, 12_000);
	tracker.report(pressed, { seedReady: true, streamOpen: false }, 12_100);
	tracker.report(pressed, { streamOpen: true }, 12_300);
	expect(events).toHaveLength(1);
	tracker.report(pressed, { promptsHeld: false }, 12_500);
	tracker.leave("closed", 20_000);
	expect(events).toHaveLength(2);
	expect(events[1]).toMatchObject({
		started_from: "resume",
		first_rows_ms: 0,
		first_rows_source: "device",
		prompt_ready_ms: 2_500,
		chat_stopped: false,
		auto_resumed: false,
		session_replaced: true,
		left_early: false,
	});
});

test("a chat that stops after it opened sends an event for Resume, and none for an automatic resume", () => {
	const { tracker, events } = track();
	tracker.screen(pressed, cloudChat, 1_050);
	tracker.report(pressed, { ...drawn, ...promptable }, 1_300);
	tracker.report(pressed, { promptsHeld: true }, 5_000);
	tracker.report(pressed, { resumed: true }, 5_010);
	tracker.report(pressed, { promptsHeld: false }, 6_000);
	expect(events).toHaveLength(1);
	tracker.report(pressed, { stopped: true }, 8_000);
	tracker.report(pressed, { resumed: true }, 9_000);
	tracker.report(pressed, { promptsHeld: true, stopped: false }, 9_010);
	tracker.report(pressed, { promptsHeld: false, stopped: true }, 9_500);
	expect(events).toHaveLength(2);
	expect(events[1]).toMatchObject({
		started_from: "resume",
		chat_stopped: true,
		auto_resumed: false,
		session_replaced: false,
		duration_ms: 500,
	});
});

test("a stopped chat and an empty chat settle without what they cannot reach", () => {
	const stopped = track();
	stopped.tracker.screen(pressed, cloudChat, 1_050);
	stopped.tracker.report(pressed, { ...drawn, stopped: true }, 2_000);
	expect(stopped.events[0]).toMatchObject({
		chat_stopped: true,
		left_early: false,
		prompt_ready_ms: null,
	});

	const empty = track();
	empty.tracker.screen(pressed, cloudChat, 1_050);
	empty.tracker.report(
		pressed,
		{ ...promptable, items: 0, empty: true },
		2_000,
	);
	expect(empty.events[0]).toMatchObject({
		left_early: false,
		first_rows_ms: null,
		first_rows_source: null,
	});
});

test("a terminal and a chat being made are not opens", () => {
	for (const screen of [
		{ ...cloudChat, kind: "terminal" as const },
		{ ...cloudChat, creating: true },
	]) {
		const { tracker, events } = track();
		tracker.screen(pressed, screen, 1_050);
		tracker.screen(pressed, { ...screen, creating: false }, 1_100);
		tracker.report(pressed, { ...drawn, ...promptable }, 1_200);
		tracker.leave("closed", 2_000);
		expect(events).toEqual([]);
	}
});
