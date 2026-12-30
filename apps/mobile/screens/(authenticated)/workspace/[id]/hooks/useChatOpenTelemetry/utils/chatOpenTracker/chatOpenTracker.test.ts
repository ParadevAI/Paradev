import { expect, test } from "bun:test";
import {
	type ChatOpenEvent,
	type ChatOpenScreen,
	createChatOpenTracker,
} from "./chatOpenTracker";

const cloudChat: ChatOpenScreen = {
	chatKey: "a",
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

function track() {
	const events: ChatOpenEvent[] = [];
	const tracker = createChatOpenTracker({
		startedAt: 1_000,
		pressed: true,
		appStart: "cold",
		send: (event) => events.push(event),
	});
	return { tracker, events };
}

test("an open sends one event, once it shows its rows and takes a prompt", () => {
	const { tracker, events } = track();
	tracker.screen(cloudChat, 1_050);
	tracker.report({ rowsSource: "stored", items: 10, storedItems: 10 }, 1_100);
	tracker.report({ rowsDrawn: true }, 1_300);
	tracker.report({ seedAttempt: true }, 1_350);
	tracker.screen(
		{ ...cloudChat, cloudStatus: "awake", boxAnswered: true },
		7_000,
	);
	tracker.report({ seedAttempt: true }, 7_000);
	tracker.report({ rowsSource: "live", items: 12, seedReady: true }, 7_400);
	tracker.report({ streamOpen: true, promptsHeld: true }, 7_600);
	expect(events).toEqual([]);
	tracker.report({ promptsHeld: false, stopped: false }, 7_900);
	tracker.report({ items: 13 }, 8_000);
	tracker.leave("closed", 9_000);
	expect(events).toEqual([
		{
			home: "cloud",
			cloud_status_at_open: "asleep",
			app_start: "cold",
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
	tracker.screen(cloudChat, 1_050);
	tracker.report({ rowsSource: "stored", rowsDrawn: true }, 1_300);
	tracker.leave("background", 5_000);
	tracker.report({ ...drawn, ...promptable }, 9_000);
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
	tracker.screen(cloudChat, 1_050);
	tracker.report({ ...drawn, ...promptable, promptsHeld: true }, 1_300);
	tracker.report({ resumed: true }, 1_400);
	tracker.screen({ ...cloudChat, sessionId: "b", listed: false }, 4_000);
	tracker.report({ promptsHeld: false }, 5_000);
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
	tracker.screen(cloudChat, 1_050);
	tracker.screen({ ...cloudChat, chatKey: "b", sessionId: "b" }, 3_000);
	tracker.report({ ...drawn, ...promptable }, 3_200);
	expect(events).toHaveLength(2);
	expect(events[0]).toMatchObject({ left_by: "switched", duration_ms: 2_000 });
	expect(events[1]).toMatchObject({
		started_from: "switch",
		app_start: "warm",
		first_rows_ms: 200,
		left_early: false,
	});
});

test("a remembered session that is gone hands its open to the chat shown instead", () => {
	const { tracker, events } = track();
	tracker.screen({ ...cloudChat, listed: false }, 1_050);
	tracker.screen({ ...cloudChat, chatKey: "b", sessionId: "b" }, 3_000);
	tracker.report({ ...drawn, ...promptable }, 3_200);
	expect(events).toHaveLength(1);
	expect(events[0]).toMatchObject({
		started_from: "press",
		first_rows_ms: 2_200,
		session_replaced: false,
	});
});

test("a stopped chat and an empty chat settle without what they cannot reach", () => {
	const stopped = track();
	stopped.tracker.screen(cloudChat, 1_050);
	stopped.tracker.report({ ...drawn, stopped: true }, 2_000);
	expect(stopped.events[0]).toMatchObject({
		chat_stopped: true,
		left_early: false,
		prompt_ready_ms: null,
	});

	const empty = track();
	empty.tracker.screen(cloudChat, 1_050);
	empty.tracker.report({ ...promptable, items: 0, empty: true }, 2_000);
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
		tracker.screen(screen, 1_050);
		tracker.screen({ ...screen, creating: false }, 1_100);
		tracker.report({ ...drawn, ...promptable }, 1_200);
		tracker.leave("closed", 2_000);
		expect(events).toEqual([]);
	}
});
