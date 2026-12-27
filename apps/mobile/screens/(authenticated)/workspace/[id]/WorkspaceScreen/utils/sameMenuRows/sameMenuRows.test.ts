import { expect, test } from "bun:test";
import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { sameMenuRows } from "./sameMenuRows";

const row = (terminalId: string, ts: number, title = "claude") =>
	({ terminalId, ts, title, kind: "chat" }) as TerminalRowData;

test("a refetch that changes nothing the menu shows keeps the menu", () => {
	expect(sameMenuRows([row("a", 1)], [row("a", 2)])).toBe(true);
	expect(sameMenuRows([row("a", 1)], [row("a", 1, "renamed")])).toBe(false);
	expect(sameMenuRows([row("a", 1)], [row("a", 1), row("b", 1)])).toBe(false);
});
