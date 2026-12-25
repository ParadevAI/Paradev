import { expect, test } from "bun:test";
import { HOTKEYS_REGISTRY } from "renderer/hotkeys/registry";
import { resolveNewTabKind } from "./resolveNewTabKind";

const chatKey = HOTKEYS_REGISTRY.NEW_CHAT.key;

function terminalInput() {
	const pane = document.createElement("div");
	pane.dataset.terminalPane = "";
	const input = document.createElement("textarea");
	pane.append(input);
	return input;
}

test("Mac binds New Chat to Cmd+T and New Terminal to Cmd+Shift+T", () => {
	expect(chatKey.mac).toMatchObject({ chord: "meta+t" });
	expect(HOTKEYS_REGISTRY.NEW_GROUP.key.mac).toMatchObject({
		chord: "meta+shift+t",
	});
});

test("Cmd+T opens another terminal only inside the focused terminal", () => {
	expect(resolveNewTabKind(terminalInput(), "mac", chatKey.mac)).toBe(
		"terminal",
	);
	expect(resolveNewTabKind(document.body, "mac", chatKey.mac)).toBe("chat");
	expect(resolveNewTabKind(document, "mac", chatKey.mac)).toBe("chat");
});

test("a custom New Chat shortcut still opens chat from a terminal", () => {
	expect(resolveNewTabKind(terminalInput(), "mac", "meta+shift+j")).toBe(
		"chat",
	);
});

test.each([
	"windows",
	"linux",
] as const)("New Chat always opens chat on %s", (platform) => {
	expect(resolveNewTabKind(terminalInput(), platform, chatKey[platform])).toBe(
		"chat",
	);
});
