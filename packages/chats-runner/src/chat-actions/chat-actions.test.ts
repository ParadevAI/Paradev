import { afterEach, describe, expect, test } from "bun:test";
import type { SketchResult } from "@superset/dev-runtime/chatTools";
import { chatActionsOverHttp } from "./chat-actions.ts";

const PICTURE = { type: "image/png", data: "iVBORw0K" };
const posted = (): SketchResult => ({
	app: { id: "s1", name: "Trip budget", saved: false },
	picture: PICTURE,
	errors: [],
});
const overHttp = () => chatActionsOverHttp("http://api.test/", "g1");

describe("replies over HTTP", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	test("post to the API's reply route naming the chat, with no credential, and surface the API's refusal", async () => {
		const calls: { url: string; init: RequestInit }[] = [];
		let status = 201;
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			calls.push({ url, init });
			return new Response(
				JSON.stringify(
					status === 201 ? {} : { message: "This is a task turn" },
				),
				{ status },
			);
		}) as unknown as typeof fetch;
		const post = overHttp().reply;
		await post("hi");
		await post("yes", "#1a2b3c4d");
		expect(calls.at(-1)!.init.body).toBe(
			'{"text":"yes","replyTo":"#1a2b3c4d"}',
		);
		calls.pop();
		expect(calls).toEqual([
			{
				url: "http://api.test/cli/reply",
				init: {
					method: "POST",
					headers: { "x-dev-chat": "g1", "content-type": "application/json" },
					body: '{"text":"hi"}',
				},
			},
		]);
		status = 409;
		await expect(post("hi")).rejects.toThrow("task turn");
	});
});

describe("updates over HTTP", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	test("post to the API naming the chat, with no credential, and surface the API's refusal", async () => {
		const calls: { url: string; init: RequestInit }[] = [];
		let status = 201;
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			calls.push({ url, init });
			return new Response(
				JSON.stringify(
					status === 201
						? {}
						: { message: "This Dev is no longer in the group" },
				),
				{ status },
			);
		}) as unknown as typeof fetch;
		const post = overHttp().sendUpdate;
		await post("hi");
		await post("yes", "#1a2b3c4d");
		expect(calls.at(-1)!.init.body).toBe(
			'{"text":"yes","replyTo":"#1a2b3c4d"}',
		);
		calls.pop();
		expect(calls).toEqual([
			{
				url: "http://api.test/cli/messages",
				init: {
					method: "POST",
					headers: { "x-dev-chat": "g1", "content-type": "application/json" },
					body: '{"text":"hi"}',
				},
			},
		]);
		status = 403;
		await expect(post("hi")).rejects.toThrow("no longer in the group");
	});
});

describe("reports over HTTP", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	test("post to the API naming the chat, and surface its refusal", async () => {
		const calls: { url: string; init: RequestInit }[] = [];
		let status = 200;
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			calls.push({ url, init });
			return new Response(
				JSON.stringify(
					status === 200
						? { reported: 1 }
						: { message: "No event 4 in this batch" },
				),
				{ status },
			);
		}) as unknown as typeof fetch;
		const report = overHttp().reportEvents;
		expect(
			await report([{ event: 1, action: "acted", note: "Drafted a reply" }]),
		).toBe(1);
		expect(calls).toEqual([
			{
				url: "http://api.test/cli/triggers/events/report",
				init: {
					method: "POST",
					headers: { "x-dev-chat": "g1", "content-type": "application/json" },
					body: '{"events":[{"event":1,"action":"acted","note":"Drafted a reply"}]}',
				},
			},
		]);
		status = 400;
		await expect(
			report([{ event: 4, action: "told", note: "" }]),
		).rejects.toThrow("No event 4");
	});
});

describe("sketches over HTTP", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	test("post to the API naming the chat, with no credential, and surface the API's refusal", async () => {
		const calls: { url: string; init: RequestInit }[] = [];
		let status = 201;
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			calls.push({ url, init });
			return new Response(
				JSON.stringify(
					status === 201
						? posted()
						: { message: "The sketch didn't build: Unexpected token" },
				),
				{ status },
			);
		}) as unknown as typeof fetch;
		const post = overHttp().sketch;
		const sketch = {
			title: "T",
			files: [{ path: "index.html", data: "PHA+" }],
		};
		expect(await post(sketch)).toEqual(posted());
		expect(calls).toEqual([
			{
				url: "http://api.test/cli/sketches",
				init: {
					method: "POST",
					headers: { "x-dev-chat": "g1", "content-type": "application/json" },
					body: JSON.stringify(sketch),
				},
			},
		]);
		status = 400;
		await expect(post(sketch)).rejects.toThrow("Unexpected token");
	});
});
