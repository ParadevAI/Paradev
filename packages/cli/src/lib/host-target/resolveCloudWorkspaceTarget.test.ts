import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { SANDBOX_GATE_READDRESSED_HEADER } from "@superset/shared/sandbox/gate";
import type { ApiClient } from "../api-client";
import { resolveCloudWorkspaceTarget } from "./resolveCloudWorkspaceTarget";

const jwt = (claims: object) => `x.${btoa(JSON.stringify(claims))}.y`;
const UNADDRESSED = jwt({ sub: "ws" });
const ADDRESSED = jwt({ sub: "ws", target: "https://box.test" });
const CACHED = jwt({ sub: "ws", target: "https://old.test" });
const WOKEN = jwt({ sub: "ws", target: "https://woken.test" });
const LISTED = () => Response.json([{ result: { data: { json: [] } } }]);

let gateStatus = 410;
let cachedAnswer: () => Response = LISTED;
const server = Bun.serve({
	port: 0,
	fetch: (request) => {
		const token = request.headers.get("authorization")?.slice(7);
		if (token === WOKEN || token === ADDRESSED) return LISTED();
		if (token === CACHED) return cachedAnswer();
		return new Response(null, { status: gateStatus });
	},
});
afterAll(() => server.stop(true));

const url = server.url.origin;
const ticketsFile = () =>
	join(resolveAppHomeDir(), "cloud-workspace-tickets.json");
const cachedTickets = (): Record<string, { token: string }> =>
	existsSync(ticketsFile())
		? JSON.parse(readFileSync(ticketsFile(), "utf8"))
		: {};

function api(calls: string[], token = UNADDRESSED): ApiClient {
	const expiresAt = new Date(Date.now() + 3_600_000);
	return {
		cloudWorkspace: {
			tickets: {
				mutate: async ({ ids }: { ids: string[] }) => {
					calls.push("tickets");
					return { tickets: [{ id: ids[0], url, token, expiresAt }] };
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
}

describe("resolveCloudWorkspaceTarget", () => {
	test("wakes once when the gate answers 410, and caches only the ticket with an address", async () => {
		gateStatus = 410;
		const calls: string[] = [];
		await resolveCloudWorkspaceTarget({
			api: api(calls),
			organizationId: "org",
			workspaceId: "ws-asleep",
		});
		expect(calls).toEqual(["tickets", "wake"]);
		expect(cachedTickets()["org:ws-asleep"]?.token).toBe(WOKEN);
	});

	test.each([
		[425, "still being set up"],
		[401, ""],
		[502, ""],
	])("never wakes on %i", async (status, message) => {
		gateStatus = status;
		const calls: string[] = [];
		await expect(
			resolveCloudWorkspaceTarget({
				api: api(calls),
				organizationId: "org",
				workspaceId: `ws-${status}`,
			}),
		).rejects.toThrow(message);
		expect(calls).toEqual(["tickets"]);
		expect(cachedTickets()[`org:ws-${status}`]).toBeUndefined();
	});

	test.each([
		[
			"a stale address",
			() =>
				new Response(LISTED().body, {
					headers: { [SANDBOX_GATE_READDRESSED_HEADER]: "1" },
				}),
		],
		["401", () => new Response(null, { status: 401 })],
		["502", () => new Response(null, { status: 502 })],
	])("a cached ticket answered with %s is replaced by a fresh one", async (_, answer) => {
		cachedAnswer = answer;
		const key = `org:ws-cached-${_}`;
		writeFileSync(
			ticketsFile(),
			JSON.stringify({
				...cachedTickets(),
				[key]: { url, token: CACHED, expiresAt: Date.now() + 3_600_000 },
			}),
		);
		const calls: string[] = [];
		await resolveCloudWorkspaceTarget({
			api: api(calls, ADDRESSED),
			organizationId: "org",
			workspaceId: `ws-cached-${_}`,
		});
		expect(calls).toEqual(["tickets"]);
		expect(cachedTickets()[key]?.token).toBe(ADDRESSED);
	});
});
