import { expect, test } from "bun:test";
import { bindingToDispatchChord } from "./binding";
import { resolveBinding } from "./resolveBinding";

test("keeps the previous Mac tab keys when a saved binding owns Control+backtick", () => {
	const overrides = { NEW_BROWSER: "ctrl+backquote" };
	expect(resolveBinding("NEW_GROUP", overrides, null, "mac")).toMatchObject({
		chord: "meta+t",
	});
	expect(resolveBinding("NEW_CHAT", overrides, null, "mac")).toMatchObject({
		chord: "meta+shift+j",
	});
	expect(resolveBinding("NEW_GROUP", overrides, null, "linux")).toMatchObject({
		chord: "ctrl+shift+t",
	});
});

test("uses only unclaimed shortcuts when both chat keys are taken", () => {
	const overrides = { NEW_GROUP: "meta+t", NEW_BROWSER: "meta+shift+j" };
	expect(resolveBinding("NEW_CHAT", overrides, null, "mac")).toBeNull();
});

test("checks a physical override against the active layout", () => {
	const overrides = { NEW_CHAT: "ctrl+k" };
	const layout = new Map([["KeyK", "`"]]);
	const terminal = resolveBinding("NEW_GROUP", overrides, layout, "mac");
	expect(bindingToDispatchChord(terminal, layout)).toBe("meta+t");
	expect(resolveBinding("NEW_GROUP", overrides, null, "mac")).toMatchObject({
		chord: "ctrl+backquote",
	});
});
