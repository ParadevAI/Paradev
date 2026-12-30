import { expect, test } from "bun:test";
import {
	loadStoredFirstPage,
	type StoredChat,
	type StoredEventsPage,
} from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";
import { QueryClient } from "@tanstack/react-query";
import { loadOlderRows } from "./loadOlderRows";

const KEY = ["chat"];

/** A prompt at 1, then a run of steps up to 1000, paged as the API pages it. */
async function longRun(
	beforeSeq: number | undefined,
	limit: number,
): Promise<StoredEventsPage> {
	const top = beforeSeq ?? 1001;
	const from = Math.max(1, top - limit);
	const events = [];
	for (let seq = from; seq < top; seq += 1) {
		const item =
			seq === 1
				? { kind: "user_message", content: [{ type: "text", text: "go" }] }
				: {
						kind: "tool_call",
						title: "ls",
						toolKind: "execute",
						toolName: "Bash",
						status: "completed",
						content: [],
						bodyOmitted: true,
					};
		events.push({
			seq,
			version: seq,
			event: {
				type: "item",
				turnId: "t1",
				item: { id: `i${seq}`, startedAtMs: seq, ...item },
			} as DurableEvent,
		});
	}
	return { epoch: "e1", events, nextBeforeSeq: from > 1 ? from : null };
}

test("a chat that opens on one long run of steps loads on until another row shows", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(KEY, await loadStoredFirstPage("s1", longRun, 40));

	expect(await loadOlderRows(queryClient, KEY, () => longRun)).toBe(true);
	const chat = queryClient.getQueryData<StoredChat>(KEY);
	expect(chat?.snapshot.items.has("i1")).toBe(true);
	expect(chat?.envelopes).toHaveLength(1000);
});

test("an older page that fails after others landed is reported", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(KEY, await loadStoredFirstPage("s1", longRun, 40));
	const failsLater = async (beforeSeq: number | undefined, limit: number) => {
		if (beforeSeq !== 961) throw new Error("offline");
		return longRun(beforeSeq, limit);
	};

	await expect(
		loadOlderRows(queryClient, KEY, () => failsLater),
	).rejects.toThrow("offline");
	expect(queryClient.getQueryData<StoredChat>(KEY)?.hasOlder).toBe(true);
});
