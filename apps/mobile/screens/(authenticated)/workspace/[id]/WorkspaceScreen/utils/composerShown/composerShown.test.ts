import { expect, test } from "bun:test";
import { composerShown } from "./composerShown";

test("a fresh chat shows its composer before the box is known", () => {
	const shown = (state: Partial<Parameters<typeof composerShown>[0]>) =>
		composerShown({
			incompatible: false,
			failedCreate: false,
			blankChat: false,
			activeTerminal: true,
			hostKnown: false,
			storedChat: false,
			launching: false,
			freshChat: false,
			...state,
		});
	expect(shown({ freshChat: true })).toBe(true);
	expect(shown({})).toBe(false);
	expect(shown({ hostKnown: true })).toBe(true);
	expect(shown({ freshChat: true, activeTerminal: false })).toBe(false);
	expect(shown({ blankChat: true, incompatible: true })).toBe(false);
});
