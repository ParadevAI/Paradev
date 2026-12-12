import { expect, test } from "bun:test";
import { storedChatPick } from "./storedChatPick";

const firstOpen = {
	tabsHydrated: true,
	sessionsUnknown: true,
	activeTerminalId: null,
	storedSessionId: "c1",
};

test("a first open picks the newest listed chat before its copy loads", () => {
	expect(storedChatPick(firstOpen)).toBe("c1");
});

test("an open session is kept", () => {
	expect(storedChatPick({ ...firstOpen, activeTerminalId: "t1" })).toBeNull();
});

test("nothing is picked before the remembered tab is restored", () => {
	expect(storedChatPick({ ...firstOpen, tabsHydrated: false })).toBeNull();
});

test("nothing is picked once the box has listed its sessions", () => {
	expect(storedChatPick({ ...firstOpen, sessionsUnknown: false })).toBeNull();
});
