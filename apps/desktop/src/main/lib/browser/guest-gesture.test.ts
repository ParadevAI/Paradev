import { describe, expect, test } from "bun:test";
import { GUEST_GESTURE_WINDOW_MS, trackGuestGesture } from "./guest-gesture";

type Listener = (...args: unknown[]) => void;

function fakeWc() {
	const listeners = new Map<string, Listener[]>();
	return {
		listeners,
		on(event: string, listener: Listener) {
			listeners.set(event, [...(listeners.get(event) ?? []), listener]);
		},
		off(event: string, listener: Listener) {
			listeners.set(
				event,
				(listeners.get(event) ?? []).filter((l) => l !== listener),
			);
		},
		fire(event: string, payload: object) {
			for (const l of listeners.get(event) ?? []) l({}, payload);
		},
	};
}

describe("trackGuestGesture", () => {
	test("no input means no gesture", () => {
		const gesture = trackGuestGesture(fakeWc() as never);
		expect(gesture.consume()).toBe(false);
	});

	test("a mouse press is one gesture, used once", () => {
		const wc = fakeWc();
		const gesture = trackGuestGesture(wc as never);
		wc.fire("before-mouse-event", { type: "mouseMove" });
		expect(gesture.consume()).toBe(false);
		wc.fire("before-mouse-event", { type: "mouseDown" });
		expect(gesture.consume()).toBe(true);
		expect(gesture.consume()).toBe(false);
	});

	test("a key press counts, a key release does not", () => {
		const wc = fakeWc();
		const gesture = trackGuestGesture(wc as never);
		wc.fire("before-input-event", { type: "keyUp" });
		expect(gesture.consume()).toBe(false);
		wc.fire("before-input-event", { type: "keyDown" });
		expect(gesture.consume()).toBe(true);
	});

	test("a gesture expires", () => {
		const wc = fakeWc();
		let time = 1_000;
		const gesture = trackGuestGesture(wc as never, () => time);
		wc.fire("before-mouse-event", { type: "mouseDown" });
		time += GUEST_GESTURE_WINDOW_MS + 1;
		expect(gesture.consume()).toBe(false);
	});

	test("a new document drops the gesture from the previous one", () => {
		const wc = fakeWc();
		const gesture = trackGuestGesture(wc as never);
		wc.fire("before-mouse-event", { type: "mouseDown" });
		wc.fire("did-navigate", {});
		expect(gesture.consume()).toBe(false);
	});

	test("dispose removes the listeners", () => {
		const wc = fakeWc();
		trackGuestGesture(wc as never).dispose();
		expect(wc.listeners.get("before-mouse-event")).toEqual([]);
		expect(wc.listeners.get("before-input-event")).toEqual([]);
		expect(wc.listeners.get("did-navigate")).toEqual([]);
	});
});
