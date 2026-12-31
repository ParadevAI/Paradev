import { describe, expect, it } from "bun:test";
import { settleSwipe } from "./settleSwipe";

const swipe = (
	open: boolean,
	translationX: number,
	velocityX: number,
	canceled = false,
) => settleSwipe({ open, translationX, velocityX, canceled });

describe("settleSwipe", () => {
	it("opens on a long drag to the right", () => {
		expect(swipe(false, 120, 40)).toBe(true);
	});

	it("opens on a short flick to the right", () => {
		expect(swipe(false, 20, 900)).toBe(true);
	});

	it("stays closed after a short slow drag", () => {
		expect(swipe(false, 30, 100)).toBe(false);
	});

	it("closes on a flick to the left", () => {
		expect(swipe(true, -20, -900)).toBe(false);
	});

	it("follows the last direction when a long drag turns back", () => {
		expect(swipe(false, 120, -700)).toBe(false);
	});

	it("uses the drag direction when the finger stopped before it lifted", () => {
		expect(swipe(true, -150, 0)).toBe(false);
	});

	it("keeps its state when the system cancels the swipe", () => {
		expect(swipe(true, -200, -900, true)).toBe(true);
	});
});
