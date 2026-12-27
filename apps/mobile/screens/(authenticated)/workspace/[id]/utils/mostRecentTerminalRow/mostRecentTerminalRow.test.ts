import { expect, test } from "bun:test";
import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { mostRecentTerminalRow } from "./mostRecentTerminalRow";

const row = (terminalId: string, ts: number) =>
	({ terminalId, ts }) as TerminalRowData;

test("picks the session with the latest activity, not the first tab", () => {
	const rows = [row("empty", 100), row("long", 300), row("older", 200)];
	expect(mostRecentTerminalRow(rows)?.terminalId).toBe("long");
});

test("keeps tab order on a tie and returns null with no sessions", () => {
	expect(
		mostRecentTerminalRow([row("first", 100), row("second", 100)])?.terminalId,
	).toBe("first");
	expect(mostRecentTerminalRow([])).toBeNull();
});
