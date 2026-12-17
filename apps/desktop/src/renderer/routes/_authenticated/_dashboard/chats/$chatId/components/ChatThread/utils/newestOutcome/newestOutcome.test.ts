import { expect, test } from "bun:test";
import type { TriggerBatch } from "@superset/chats-core";
import { newestOutcome } from "./newestOutcome";

const batch = (
	id: string,
	at: string,
	outcome: string | null,
	finished = true,
): TriggerBatch => ({
	id,
	chatId: "c1",
	triggerId: "tr1",
	toolkit: "tasks",
	count: 1,
	at,
	outcome,
	finished,
});

test("the newest finished batch of the line that said something; else none", () => {
	const batches = [
		batch("b1", "2026-12-17T09:00:00Z", "Closed the issue"),
		batch("b2", "2026-12-17T10:00:00Z", "Told Maya"),
		batch("b3", "2026-12-17T11:00:00Z", null, false),
		batch("b4", "2026-12-17T12:00:00Z", "Not in this line"),
	];
	expect(newestOutcome(batches, ["b1", "b2", "b3"])).toBe("Told Maya");
	expect(newestOutcome(batches, ["b3"])).toBeNull();
});
