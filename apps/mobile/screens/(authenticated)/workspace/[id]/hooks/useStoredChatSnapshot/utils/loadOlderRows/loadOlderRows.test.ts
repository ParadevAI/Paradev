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

test("an older page that holds only a reply the list hides is not a new row", async () => {
	const item = (seq: number, fields: object) => ({
		seq,
		version: seq,
		event: {
			type: "item",
			turnId: `t${seq}`,
			item: { id: `i${seq}`, startedAtMs: seq, ...fields },
		} as DurableEvent,
	});
	const message = (text: string) => ({
		kind: "user_message",
		content: [{ type: "text", text }],
	});
	const session = {
		seq: 4,
		version: 4,
		event: {
			type: "session",
			session: { status: "idle", harness: "claude-acp" },
		} as DurableEvent,
	};
	const refusedKey = item(2, {
		kind: "agent_message",
		text: "Invalid API key · Fix external API key",
	});
	const pages: Record<number, StoredEventsPage> = {
		5: {
			epoch: "e1",
			events: [item(3, message("again")), session],
			nextBeforeSeq: 3,
		},
		3: { epoch: "e1", events: [refusedKey], nextBeforeSeq: 2 },
		2: { epoch: "e1", events: [item(1, message("go"))], nextBeforeSeq: null },
	};
	const read = async (beforeSeq = 5) => pages[beforeSeq] as StoredEventsPage;
	const queryClient = new QueryClient();
	queryClient.setQueryData(KEY, await loadStoredFirstPage("s1", read, 40));

	expect(await loadOlderRows(queryClient, KEY, () => read)).toBe(true);
	const chat = queryClient.getQueryData<StoredChat>(KEY);
	expect(chat?.snapshot.items.has("i1")).toBe(true);
});
