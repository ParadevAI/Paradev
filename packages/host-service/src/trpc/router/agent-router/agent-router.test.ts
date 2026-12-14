import { afterEach, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import type { HostServiceContext } from "../../../types";
import { createCallerFactory } from "../../index";
import { agentRouterRouter, makeRouterAccountDefault } from "./agent-router";
import { localDefaultAgents, routeStatePath } from "./route-state";
import type { RouterAccount } from "./types";

const ORG = "33333333-2222-4333-8444-555555555555";
const ID = "44444444-2222-4333-8444-555555555555";

const added: RouterAccount = {
	id: ID,
	agent: "claude",
	kind: "subscription",
	provider: "anthropic",
	label: "Claude Code",
	email: null,
	plan: null,
	hint: "…fgAA",
	isDefault: true,
	priority: 0,
	status: "ok",
	statusDetail: null,
	quota: [],
	quotaAt: null,
	expiresAt: null,
	lastUsedAt: null,
	createdAt: new Date(0).toISOString(),
};

const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
	for (const agent of ["claude", "codex"] as const) {
		rmSync(routeStatePath(agent, ORG), { force: true });
	}
	rmSync(join(resolveAppHomeDir(), "state", "agent-local-default-claude"), {
		force: true,
	});
});

function markLocalDefault() {
	const state = join(resolveAppHomeDir(), "state");
	mkdirSync(state, { recursive: true });
	writeFileSync(join(state, "agent-local-default-claude"), "");
}

test("making an added account the default clears the local default when the router answers with no account", async () => {
	markLocalDefault();
	const fetcher = (async (url: string, init?: RequestInit) =>
		init?.method === "POST" && url.endsWith(`/v1/accounts/${ID}/default`)
			? new Response(null, { status: 204 })
			: Response.json({ accounts: [added] })) as unknown as typeof fetch;

	const { account } = await makeRouterAccountDefault(
		{ organizationId: ORG, fetch: fetcher },
		ID,
	);

	expect(account.id).toBe(ID);
	expect(localDefaultAgents()).toEqual([]);
});

test("a failed account read switches nothing and keeps the local default", async () => {
	markLocalDefault();
	const posts: string[] = [];
	const fetcher = (async (url: string, init?: RequestInit) => {
		if (init?.method === "POST") posts.push(url);
		return new Response(null, { status: 503 });
	}) as unknown as typeof fetch;

	await expect(
		makeRouterAccountDefault({ organizationId: ORG, fetch: fetcher }, ID),
	).rejects.toThrow();

	expect(posts).toEqual([]);
	expect(localDefaultAgents()).toEqual(["claude"]);
});

test("a Claude token account is added with the email the person gave", async () => {
	const bodies: unknown[] = [];
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		if (init?.method === "POST") {
			bodies.push(JSON.parse(String(init.body)));
			return Response.json({ account: added });
		}
		return Response.json({ accounts: [added] });
	}) as unknown as typeof fetch;
	const caller = createCallerFactory(agentRouterRouter)({
		isAuthenticated: true,
		organizationId: ORG,
	} as unknown as HostServiceContext);

	await caller.addClaudeToken({
		token: "sk-ant-oat01-test",
		label: "work",
		email: "me@example.com",
	});

	expect(bodies).toEqual([
		{
			agent: "claude",
			kind: "subscription",
			token: "sk-ant-oat01-test",
			label: "work",
			email: "me@example.com",
		},
	]);
});
