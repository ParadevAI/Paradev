import { afterAll, describe, expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import type { AnyOperation } from "../../operation";
import { pagesStorage } from "./storage";
import { readStorage, writeStorage } from "./storage-client";
import { pagesStorageRemove } from "./storage-remove";
import { pagesStorageSet } from "./storage-set";

const PAGE_ID = "3f7a1c22-9c2e-4e3a-9a8b-1f0b6c2d4e55";

const seen: {
	url: string;
	method: string;
	authorization: string | null;
	body: unknown;
}[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: {} };
const realtime = Bun.serve({
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		seen.push({
			url: url.pathname + url.search,
			method: request.method,
			authorization: request.headers.get("authorization"),
			body: request.method === "POST" ? await request.json() : null,
		});
		return Response.json(reply.body, { status: reply.status });
	},
});
afterAll(() => realtime.stop());

const context: ToolContext = {
	organizationId: "org",
	api: {
		page: { get: { query: async () => ({ id: PAGE_ID }) } },
	} as unknown as ToolContext["api"],
	workspaceHost: async () => {
		throw new Error("unused");
	},
	host: async () => {
		throw new Error("unused");
	},
	realtime: async () => ({
		url: `http://127.0.0.1:${realtime.port}`,
		jwt: "user-jwt",
	}),
};

const call = async (operation: AnyOperation, input: Record<string, unknown>) =>
	operation.run(operation.input.parse(input), context);

describe("page storage operations", () => {
	test("reads one key from realtime with the user's token, by slug", async () => {
		seen.length = 0;
		reply = {
			status: 200,
			body: { pageId: PAGE_ID, key: "votes", records: [] },
		};
		expect(await call(pagesStorage, { slug: "q3", key: "votes" })).toEqual({
			pageId: PAGE_ID,
			key: "votes",
			records: [],
		});
		expect({
			url: seen[0]?.url,
			authorization: seen[0]?.authorization,
		}).toEqual({
			url: `/v2/page/${PAGE_ID}/storage/records?key=votes`,
			authorization: "Bearer user-jwt",
		});
	});

	test("an omitted or null key asks for the key list", async () => {
		seen.length = 0;
		reply = { status: 200, body: { pageId: PAGE_ID, keys: [] } };
		await call(pagesStorage, { id: PAGE_ID });
		await call(pagesStorage, { id: PAGE_ID, key: null });
		expect(seen.map((request) => request.url)).toEqual([
			`/v2/page/${PAGE_ID}/storage/records`,
			`/v2/page/${PAGE_ID}/storage/records`,
		]);
	});

	test("reads a private key with its scope", async () => {
		seen.length = 0;
		reply = {
			status: 200,
			body: { pageId: PAGE_ID, key: "draft", scope: "private", records: [] },
		};
		await call(pagesStorage, { id: PAGE_ID, key: "draft", scope: "private" });
		expect(seen[0]?.url).toBe(
			`/v2/page/${PAGE_ID}/storage/records?key=draft&scope=private`,
		);
	});

	test("passes on realtime's refusal with a hint", async () => {
		reply = {
			status: 403,
			body: { error: "You cannot read this page's storage" },
		};
		const read = call(pagesStorage, { id: PAGE_ID });
		await expect(read).rejects.toBeInstanceOf(ToolError);
		await expect(read).rejects.toMatchObject({
			message: "You cannot read this page's storage",
			hint: expect.stringContaining("just_me"),
		});
	});

	test("set posts a shared write as the user", async () => {
		seen.length = 0;
		reply = { status: 200, body: { ok: true } };
		expect(
			await call(pagesStorageSet, {
				id: PAGE_ID,
				key: "data",
				value: { deals: 3 },
				scope: "shared",
			}),
		).toEqual({ ok: true });
		expect(seen[0]).toEqual({
			url: `/v2/page/${PAGE_ID}/storage/records`,
			method: "POST",
			authorization: "Bearer user-jwt",
			body: { op: "set", key: "data", value: { deals: 3 }, scope: "shared" },
		});
	});

	test("set refuses an omitted value but stores an explicit null", async () => {
		seen.length = 0;
		reply = { status: 200, body: { ok: true } };
		expect(() =>
			call(pagesStorageSet, { id: PAGE_ID, key: "data", scope: "shared" }),
		).toThrow(/value is required/);
		expect(seen).toEqual([]);
		await call(pagesStorageSet, { id: PAGE_ID, key: "data", value: null });
		expect(seen[0]?.body).toEqual({
			op: "set",
			key: "data",
			value: null,
			scope: "slot",
		});
	});

	test("remove posts a remove", async () => {
		seen.length = 0;
		reply = { status: 200, body: { ok: true } };
		await call(pagesStorageRemove, { slug: "q3", key: "data" });
		expect(seen[0]?.body).toEqual({ op: "remove", key: "data", scope: "slot" });
	});

	test("a write that gets a bare 404 names a missing or unpublished page", async () => {
		reply = { status: 404, body: null };
		await expect(
			call(pagesStorageSet, { id: PAGE_ID, key: "data", value: 1 }),
		).rejects.toThrow("Page not found or not published (404)");
	});

	test("a context without realtime access says so", async () => {
		const { realtime: _, ...without } = context;
		await expect(
			pagesStorage.run(pagesStorage.input.parse({ id: PAGE_ID }), without),
		).rejects.toThrow("Page storage is not reachable from here");
	});
});

describe("storage client", () => {
	test("encodes the key on the query", async () => {
		let url = "";
		await readStorage({
			realtimeUrl: "https://realtime.test",
			jwt: "jwt",
			pageId: "page-1",
			key: "a b",
			fetchImpl: (async (u: string) => {
				url = u;
				return Response.json({ pageId: "page-1", key: "a b", records: [] });
			}) as unknown as typeof fetch,
		});
		expect(url).toBe(
			"https://realtime.test/v2/page/page-1/storage/records?key=a%20b",
		);
	});

	test("a full page names the cap", async () => {
		await expect(
			writeStorage({
				realtimeUrl: "https://rt.test",
				jwt: "user-jwt",
				pageId: "page-1",
				request: { op: "set", key: "data", value: 1 },
				fetchImpl: (async () =>
					Response.json(
						{ error: "quota_exceeded: a page stores at most 20971520 bytes" },
						{ status: 413 },
					)) as unknown as typeof fetch,
			}),
		).rejects.toThrow(/at most 20971520 bytes/);
	});

	test("a write that never answers times out", async () => {
		const write = writeStorage({
			realtimeUrl: "https://rt.test",
			jwt: "user-jwt",
			pageId: "page-1",
			request: { op: "set", key: "data", value: 1 },
			timeoutMs: 1,
			fetchImpl: ((_url: string, init?: RequestInit) =>
				new Promise((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					);
				})) as unknown as typeof fetch,
		});
		await expect(write).rejects.toMatchObject({
			message: "Page storage did not answer within 0.001 seconds",
		});
	});

	test("a 403 write says writes need organization membership", async () => {
		const write = writeStorage({
			realtimeUrl: "https://rt.test",
			jwt: "user-jwt",
			pageId: "page-1",
			request: { op: "set", key: "data", value: 1, scope: "shared" },
			fetchImpl: (async () =>
				Response.json(
					{ error: "You cannot write this page's storage" },
					{ status: 403 },
				)) as unknown as typeof fetch,
		});
		await expect(write).rejects.toMatchObject({
			message: "You cannot write this page's storage",
			hint: expect.stringContaining(
				"signed-in members of the page's organization",
			),
		});
	});
});
