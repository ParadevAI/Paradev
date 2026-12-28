import { describe, expect, test } from "bun:test";
import {
	type AppendInput,
	HANDOVER_KEY,
	handoverEntry,
	handoverNoteOf,
	httpSessionLog,
	isFresh,
	SessionLogGone,
	type TranscriptRow,
} from "./sessionLog.ts";

/** The realtime session routes in memory: a seen step key is dropped, and the transcript is read in pages. */
function fakeHub(pageSize: number) {
	const steps = new Set<string>();
	const transcript: TranscriptRow[] = [];
	const acp: unknown[] = [];
	const tickets: string[] = [];
	const inbox = new Map<string, { text: string; read: boolean }>();
	const handle = async (url: URL, init?: RequestInit) => {
		const path = url.pathname.replace("/v2/agent-runtime/sessions/s1/", "");
		const body = init?.body ? JSON.parse(String(init.body)) : null;
		if (path === "append" && body.kind === "message") {
			if (inbox.has(body.messageId)) return { duplicate: true };
			inbox.set(body.messageId, { text: body.text, read: false });
			return { duplicate: false };
		}
		if (path === "append" && body.kind === "read") {
			for (const id of body.messageIds as string[]) {
				const message = inbox.get(id);
				if (message) message.read = true;
			}
			return { duplicate: false };
		}
		if (path === "inbox")
			return {
				messages: [...inbox]
					.filter(([, message]) => !message.read)
					.map(([id, message]) => ({ id, text: message.text })),
			};
		if (path === "append") {
			const input = body as AppendInput;
			if (steps.has(input.stepKey)) return { duplicate: true };
			steps.add(input.stepKey);
			for (const entry of input.transcript ?? [])
				transcript.push({
					seq: transcript.length + 1,
					stepKey: input.stepKey,
					entry,
				});
			acp.push(...(input.acp ?? []));
			return { duplicate: false };
		}
		if (path === "transcript" && url.searchParams.has("stepKey"))
			return {
				entries: transcript.filter(
					(row) => row.stepKey === url.searchParams.get("stepKey"),
				),
			};
		if (path === "transcript") {
			const after = Number(url.searchParams.get("after"));
			const turnId = url.searchParams.get("turnId");
			return {
				entries: transcript
					.filter((row) => row.seq > after)
					.filter((row) => !turnId || row.stepKey.startsWith(`${turnId}:`))
					.slice(0, pageSize),
			};
		}
		throw new Error(`no route ${path}`);
	};
	const fetch = (async (input: string, init?: RequestInit) => {
		tickets.push(new Headers(init?.headers).get("authorization") ?? "");
		return Response.json(await handle(new URL(input), init));
	}) as unknown as typeof globalThis.fetch;
	return { fetch, acp, tickets };
}

const logOn = (hub: ReturnType<typeof fakeHub>) =>
	httpSessionLog({
		baseUrl: "http://realtime.test/",
		sessionId: "s1",
		writeTicket: async () => "ticket-1",
		fetch: hub.fetch,
	});

describe("the session log", () => {
	test("reads back what it wrote, oldest first, across pages", async () => {
		const hub = fakeHub(2);
		const log = logOn(hub);
		await log.append({
			stepKey: "t1:0:1:0",
			turnId: "t1",
			transcript: [{ n: 1 }, { n: 2 }],
		});
		await log.append({
			stepKey: "t1:0:1:1",
			turnId: "t1",
			transcript: [{ n: 3 }],
		});
		expect(await log.read()).toEqual([
			{ seq: 1, stepKey: "t1:0:1:0", entry: { n: 1 } },
			{ seq: 2, stepKey: "t1:0:1:0", entry: { n: 2 } },
			{ seq: 3, stepKey: "t1:0:1:1", entry: { n: 3 } },
		]);
		expect(new Set(hub.tickets)).toEqual(new Set(["Bearer ticket-1"]));
	});

	test("reads one turn without the rest of the session", async () => {
		const log = logOn(fakeHub(2));
		for (const turnId of ["t1", "t2"])
			await log.append({
				stepKey: `${turnId}:0:1:0`,
				turnId,
				transcript: [{ n: 1 }, { n: 2 }, { n: 3 }],
			});
		expect(await log.readTurn("t2")).toEqual([
			{ seq: 4, stepKey: "t2:0:1:0", entry: { n: 1 } },
			{ seq: 5, stepKey: "t2:0:1:0", entry: { n: 2 } },
			{ seq: 6, stepKey: "t2:0:1:0", entry: { n: 3 } },
		]);
	});

	test("a repeated step key is dropped", async () => {
		const hub = fakeHub(10);
		const log = logOn(hub);
		const step: AppendInput = {
			stepKey: "t1:0:1:0",
			turnId: "t1",
			acp: [{ sessionUpdate: "agent_message_chunk" }],
			transcript: [{ n: 1 }],
		};
		expect(await log.append(step)).toEqual({ duplicate: false });
		expect(await log.append(step)).toEqual({ duplicate: true });
		expect(await log.read()).toHaveLength(1);
		expect(hub.acp).toHaveLength(1);
	});

	test("a message from outside a step is kept once by its id and read until a step marks it read", async () => {
		const log = logOn(fakeHub(10));
		expect(
			await log.sendMessage({ messageId: "m1", text: "and 2023" }),
		).toEqual({ duplicate: false });
		expect(
			await log.sendMessage({ messageId: "m1", text: "and 2023" }),
		).toEqual({ duplicate: true });
		expect(await log.unread()).toEqual([{ id: "m1", text: "and 2023" }]);
		await log.markRead(["m1"]);
		expect(await log.unread()).toEqual([]);
	});

	test("reads one step's entries by its key", async () => {
		const log = logOn(fakeHub(10));
		await log.append({ stepKey: "a", turnId: "t1", transcript: [{ n: 1 }] });
		await log.append({ stepKey: "b", turnId: "t1", transcript: [{ n: 2 }] });
		expect(await log.readStep("b")).toEqual([
			{ seq: 2, stepKey: "b", entry: { n: 2 } },
		]);
	});

	test("a deleted log is gone: reads and writes throw SessionLogGone", async () => {
		const log = httpSessionLog({
			baseUrl: "http://realtime.test",
			sessionId: "s1",
			writeTicket: async () => "ticket-1",
			fetch: (async () =>
				Response.json(
					{ error: "The session was deleted" },
					{ status: 410 },
				)) as unknown as typeof fetch,
		});
		await expect(log.read()).rejects.toBeInstanceOf(SessionLogGone);
		await expect(
			log.append({ stepKey: "a", turnId: "t1" }),
		).rejects.toBeInstanceOf(SessionLogGone);
	});

	test("a rolled-over session's first entry holds the handover note, and the session is fresh until a turn ran in it", () => {
		const first = {
			seq: 1,
			stepKey: HANDOVER_KEY,
			entry: handoverEntry("Alice likes green tea.", new Date(0)),
		};
		expect(handoverNoteOf([first])).toBe("Alice likes green tea.");
		expect(handoverNoteOf([])).toBeNull();
		expect(isFresh([first])).toBe(true);
		const settings = {
			seq: 2,
			stepKey: "t1:0:0:0",
			entry: { type: "model_change" },
		};
		expect(isFresh([first, settings])).toBe(true);
		const heard = {
			seq: 3,
			stepKey: "t1:0:1:0",
			entry: { type: "message", message: { role: "user" } },
		};
		expect(isFresh([first, settings, heard])).toBe(false);
		expect(first.entry).toMatchObject({ type: "custom", parentId: null });
	});
});
