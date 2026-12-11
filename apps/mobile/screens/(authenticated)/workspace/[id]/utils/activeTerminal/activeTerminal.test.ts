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
			rememberedTerminalId: "old-chat",
			listed: true,
			rowsUnknown: false,
			restartingShell: null,
			rows: [row("old-chat")],
		}),
	).toBe("launch");
});
