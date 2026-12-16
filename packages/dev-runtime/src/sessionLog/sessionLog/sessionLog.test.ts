import { describe, expect, test } from "bun:test";
import {
	type AppendInput,
	httpSessionLog,
	type TranscriptRow,
} from "./sessionLog.ts";

/** The realtime session routes in memory: a seen step key is dropped, and the transcript is read in pages. */
function fakeHub(pageSize: number) {
	const steps = new Set<string>();
	const transcript: TranscriptRow[] = [];
	const acp: unknown[] = [];
	const tickets: string[] = [];
	const handle = async (url: URL, init?: RequestInit) => {
		const path = url.pathname.replace("/v2/agent-runtime/sessions/s1/", "");
		if (path === "append") {
			const input = JSON.parse(String(init?.body)) as AppendInput;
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
		if (path === "transcript") {
			const after = Number(url.searchParams.get("after"));
			return {
				entries: transcript.filter((row) => row.seq > after).slice(0, pageSize),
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
});
