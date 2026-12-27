import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { SANDBOX_GATE_READDRESSED_HEADER } from "@superset/shared/sandbox/gate";
import { TRPCClientError } from "@trpc/client";
import type { ApiClient } from "../api-client";
import { resolveCloudWorkspaceTarget } from "./resolveCloudWorkspaceTarget";

const jwt = (target: string) => `x.${btoa(JSON.stringify({ target }))}.y`;
const CACHED = jwt("https://cached.test");
const FRESH = jwt("https://fresh.test");
const WOKEN = jwt("https://woken.test");
const listed = () => Response.json([{ result: { data: { json: [] } } }]);

let answers: Record<string, () => Response> = {};
const server = Bun.serve({
	port: 0,
	fetch: (request) =>
		(
			answers[request.headers.get("authorization")?.slice(7) ?? ""] ??
			(() => new Response(null, { status: 502 }))
		)(),
});
afterAll(() => server.stop(true));

const url = server.url.origin;
const expiresAt = new Date(Date.now() + 3_600_000);
const ticketsFile = () =>
	join(resolveAppHomeDir(), "cloud-workspace-tickets.json");
const cachedToken = (key: string): string | undefined =>
	existsSync(ticketsFile())
		? JSON.parse(readFileSync(ticketsFile(), "utf8"))[key]?.token
		: undefined;

let calls: string[] = [];
let ticketsMissing = false;
const api = {
	cloudWorkspace: {
		tickets: {
			mutate: async ({ ids }: { ids: string[] }) => {
				calls.push("tickets");
				if (ticketsMissing) {
					throw new TRPCClientError(
						'No procedure found on path "cloudWorkspace.tickets"',
					);
				}
				return { tickets: [{ id: ids[0], url, token: FRESH, expiresAt }] };
			},
		},
		hostTicket: {
			mutate: async () => {
				calls.push("hostTicket");
				return { url, token: FRESH, expiresAt };
			},
		},
		access: {
			mutate: async () => {
				calls.push("wake");
				return { url, token: WOKEN, expiresAt };
			},
		},
	},
} as unknown as ApiClient;

const resolve = (workspaceId: string) =>
	resolveCloudWorkspaceTarget({ api, organizationId: "org", workspaceId });

beforeEach(() => {
	calls = [];
	ticketsMissing = false;
	answers = { [FRESH]: listed, [WOKEN]: listed };
});

describe("resolveCloudWorkspaceTarget", () => {
	test("a cached ticket that fails is evicted and replaced by a fresh one", async () => {
		writeFileSync(
			ticketsFile(),
			JSON.stringify({
				"org:ws-cached": { url, token: CACHED, expiresAt: expiresAt.getTime() },
			}),
		);
		answers[CACHED] = () => new Response(null, { status: 401 });
		await resolve("ws-cached");
		expect(calls).toEqual(["tickets"]);
		expect(cachedToken("org:ws-cached")).toBe(FRESH);
	});

	test("a fresh ticket whose address moved recovers through one wake", async () => {
		answers[FRESH] = () =>
			new Response(listed().body, {
				headers: { [SANDBOX_GATE_READDRESSED_HEADER]: "1" },
			});
		await resolve("ws-moved");
		expect(calls).toEqual(["tickets", "wake"]);
		expect(cachedToken("org:ws-moved")).toBe(WOKEN);
	});

	test("a box still being set up says so and is not woken", async () => {
		answers[FRESH] = () => new Response(null, { status: 425 });
		await expect(resolve("ws-new")).rejects.toThrow("still being set up");
		expect(calls).toEqual(["tickets"]);
	});

	test("a box that fails after the wake surfaces a readable error", async () => {
		answers = {};
		await expect(resolve("ws-dead")).rejects.toThrow(
			"Cloud workspace ws-dead did not answer: the gate answered 502",
		);
		expect(calls).toEqual(["tickets", "wake"]);
	});

	test("an API without tickets falls back to hostTicket", async () => {
		ticketsMissing = true;
		await resolve("ws-old-api");
		expect(calls).toEqual(["tickets", "hostTicket"]);
	});
});
