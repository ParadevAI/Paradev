import { expect, test } from "bun:test";
import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { activeSession } from "./activeSession";

const shell = { terminalId: "t1", ts: 2 } as TerminalRowData;

test("a chat absent from an unanswered chat list stays selected; an answered list or an unknown session falls back", () => {
	const base = { candidates: ["c1"], rows: [shell], listed: true };
	expect(
		activeSession({ ...base, chatsListed: false, knownChats: ["c1"] }),
	).toBe("c1");
	expect(
		activeSession({ ...base, chatsListed: true, knownChats: ["c1"] }),
	).toBe("t1");
	expect(activeSession({ ...base, chatsListed: false, knownChats: [] })).toBe(
		"t1",
	);
});
