import { expect, test } from "bun:test";
import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { activeTerminal } from "./activeTerminal";

const row = (terminalId: string) => ({ terminalId, ts: 1 }) as TerminalRowData;

test("New session from inside a chat shows the new chat", () => {
	expect(
		activeTerminal({
			launchingSession: null,
			tabsHydrated: true,
			pick: { terminalId: "old-chat", tab: "old-chat" },
			tab: "launch",
			fresh: "launch",
			dropped: [],
			rememberedTerminalId: "old-chat",
			listed: true,
			rowsUnknown: false,
			settling: false,
			storedChats: new Set(),
			autoPicked: null,
			restartingShell: null,
			rows: [row("old-chat")],
		}),
	).toBe("launch");
});

test("a launch whose start failed is never shown, though the tab and pick still name it", () => {
	const failed = {
		launchingSession: null,
		tabsHydrated: true,
		pick: { terminalId: "launch", tab: "launch" },
		tab: "launch",
		fresh: undefined,
		dropped: ["launch"],
		rememberedTerminalId: "old-chat",
		listed: true,
		rowsUnknown: false,
		settling: false,
		storedChats: new Set(),
		autoPicked: null,
		restartingShell: null,
		rows: [row("old-chat")],
	};
	expect(activeTerminal(failed)).toBe("old-chat");
	expect(activeTerminal({ ...failed, listed: false })).toBe("old-chat");
	expect(
		activeTerminal({
			...failed,
			fresh: "launch",
			rememberedTerminalId: undefined,
		}),
	).toBe("old-chat");
});

const listedBox = {
	launchingSession: null,
	tabsHydrated: true,
	pick: null,
	tab: undefined,
	fresh: undefined,
	dropped: [],
	rememberedTerminalId: "older-chat",
	listed: true,
	rowsUnknown: false,
	storedChats: new Set(["older-chat", "newest-chat"]),
	autoPicked: null,
	restartingShell: null,
	rows: [row("newest-chat")],
};

test("a remembered chat the box does not list stays open when the API keeps it", () => {
	expect(activeTerminal(listedBox)).toBe("older-chat");
});

test("a remembered chat the box lists stays open over a newer one", () => {
	expect(
		activeTerminal({
			...listedBox,
			rows: [row("newest-chat"), row("older-chat")],
		}),
	).toBe("older-chat");
});

test("the remembered tab is kept while a woken box settles and the API's chats are unknown", () => {
	expect(
		activeTerminal({ ...listedBox, storedChats: null, settling: true }),
	).toBe("older-chat");
});

test("the remembered tab is kept on an awake box until the API answers", () => {
	expect(activeTerminal({ ...listedBox, storedChats: null })).toBe(
		"older-chat",
	);
});

test("a chat the screen picked itself is kept while the box settles", () => {
	expect(
		activeTerminal({
			...listedBox,
			autoPicked: "older-chat",
			settling: true,
		}),
	).toBe("older-chat");
});

test("a session the API does not keep falls back even while the box settles", () => {
	expect(
		activeTerminal({ ...listedBox, storedChats: new Set(), settling: true }),
	).toBe("newest-chat");
});

test("a remembered session neither the box nor the API knows falls back to the newest row", () => {
	expect(activeTerminal({ ...listedBox, storedChats: new Set() })).toBe(
		"newest-chat",
	);
});

test("a chat the screen picked itself falls back when the box does not list it", () => {
	expect(activeTerminal({ ...listedBox, autoPicked: "older-chat" })).toBe(
		"newest-chat",
	);
});

test("a chat closed on this screen gives way to the newest listed session, though the API still stores it", () => {
	expect(
		activeTerminal({
			...listedBox,
			settling: false,
			pick: { terminalId: "closed-chat", tab: null },
			dropped: ["closed-chat"],
			storedChats: new Set(["closed-chat", "other-chat"]),
			rememberedTerminalId: "closed-chat",
			rows: [row("closed-chat"), row("other-chat")],
		}),
	).toBe("other-chat");
});
