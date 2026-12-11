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
			failedLaunch: null,
			rememberedTerminalId: "old-chat",
			listed: true,
			rowsUnknown: false,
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
		failedLaunch: "launch",
		rememberedTerminalId: "old-chat",
		listed: true,
		rowsUnknown: false,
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
