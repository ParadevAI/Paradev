import { expect, test } from "bun:test";
import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { sessionsNeedingMe } from "./sessionsNeedingMe";

const row = (terminalId: string, attention: TerminalRowData["attention"]) =>
	({ terminalId, attention }) as TerminalRowData;

test("counts other sessions that wait on the user", () => {
	const rows = [
		row("open", "review"),
		row("asks", "permission"),
		row("broke", "failed"),
		row("done", "review"),
		row("busy", "working"),
		row("quiet", null),
	];
	expect(sessionsNeedingMe(rows, "open")).toBe("3");
});

test("shows no badge when nothing else waits", () => {
	expect(
		sessionsNeedingMe([row("open", "review"), row("busy", "working")], "open"),
	).toBeUndefined();
});
