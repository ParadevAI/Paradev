import { expect, test } from "bun:test";
import { sessionsMenuHeld } from "./sessionsMenuHeld";

test("a cloud workspace's menu holds until its box is listed and settled", () => {
	const held = (state: Partial<Parameters<typeof sessionsMenuHeld>[0]>) =>
		sessionsMenuHeld({
			cloud: true,
			hostKnown: true,
			listed: true,
			settling: false,
			...state,
		});
	expect(held({ hostKnown: false })).toBe(true);
	expect(held({ listed: false })).toBe(true);
	expect(held({ settling: true })).toBe(true);
	expect(held({})).toBe(false);
	expect(held({ cloud: false, hostKnown: false, listed: false })).toBe(false);
});
