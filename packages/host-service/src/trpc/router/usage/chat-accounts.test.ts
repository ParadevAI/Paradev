import { expect, mock, test } from "bun:test";
import type { RouterAccount } from "../agent-router/types";
import {
	changeLimitedAccount,
	chatAccountChoices,
	pinsChatAccount,
} from "./chat-accounts";
import type { UsageAccount } from "./types";

function routerLogin(
	id: string,
	overrides: Partial<RouterAccount> = {},
): RouterAccount {
	return {
		id,
		agent: "codex",
		kind: "subscription",
		provider: "openai",
		label: id,
		email: null,
		plan: null,
		hint: id,
		isDefault: false,
		priority: 0,
		status: "ok",
		statusDetail: null,
		quota: [],
		quotaAt: null,
		expiresAt: null,
		lastUsedAt: null,
		createdAt: new Date(0).toISOString(),
		...overrides,
	};
}

function login(
	selection: string | null,
	overrides: Partial<UsageAccount> = {},
): UsageAccount {
	return {
		agent: "codex",
		credentialKind: "subscription",
		accountKey: selection ?? "system",
		sourceLabel: selection ?? "system",
		email: null,
		plan: null,
		status: "ok",
		statusDetail: null,
		windows: [],
		creditsBalance: null,
		extraUsage: null,
		selection,
		isDefault: false,
		fetchedAt: new Date(0),
		...overrides,
	};
}

test("a limited login can switch only to other usable accounts of this agent", () => {
	const email = "work@example.com";
	const result = chatAccountChoices(
		"codex",
		[
			routerLogin("Work", { email, isDefault: true, status: "limit_reached" }),
			routerLogin("Claude", { agent: "claude" }),
			routerLogin("Revoked", { status: "revoked" }),
			routerLogin("Full", { status: "limit_reached" }),
			routerLogin("Exhausted", {
				quota: [
					{
						id: "five_hour",
						label: "Session",
						usedPercent: 100,
						resetsAt: null,
					},
				],
			}),
			routerLogin("Personal"),
		],
		[
			login(null, { email }),
			login("expired", { status: "token_expired" }),
			login("offline", { status: "signed_out" }),
			login("full", {
				windows: [
					{
						id: "five_hour",
						label: "Session",
						usedPercent: 100,
						resetsAt: null,
					},
				],
			}),
			login("spare", {
				windows: [
					{
						id: "five_hour",
						label: "Session",
						usedPercent: 23,
						resetsAt: null,
					},
				],
			}),
		],
		false,
		null,
	);
	expect(result.current).toBe("Work");
	expect(result.choices).toEqual([
		{
			key: "router:Personal",
			name: "Personal",
			managed: true,
			api: false,
			percent: null,
		},
		{
			key: "local:spare",
			name: "spare",
			managed: false,
			api: false,
			percent: 23,
		},
	]);
});

test("a local default leaves the router and system login available", () => {
	const result = chatAccountChoices(
		"codex",
		[routerLogin("Work", { isDefault: true })],
		[login("studio"), login(null)],
		true,
		"studio",
	);
	expect(result.current).toBe("studio");
	expect(result.choices.map((choice) => choice.key)).toEqual([
		"router:Work",
		"local:",
	]);
});

const scheduled = { resumeAtReset: true, revision: 0 };

test("a failed account switch restores a scheduled resume across session snapshots", async () => {
	const respond = mock((_action: string) => {});
	await expect(
		changeLimitedAccount({
			getLimit: () => ({ ...scheduled }),
			respond,
			select: async () => {
				throw new Error("offline");
			},
			stillLimited: () => true,
			relaunch: async () => true,
		}),
	).rejects.toThrow("offline");
	expect(respond.mock.calls).toEqual([
		["cancel_resume_at_reset"],
		["resume_at_reset"],
	]);
});

test("a chat that continued during account selection is never restarted or rearmed", async () => {
	const respond = mock((_action: string) => {});
	const relaunch = mock(async () => true);
	let limited = true;
	expect(
		await changeLimitedAccount({
			getLimit: () => (limited ? scheduled : undefined),
			respond,
			select: async () => {
				limited = false;
			},
			stillLimited: () => limited,
			relaunch,
		}),
	).toBe(false);
	expect(respond.mock.calls).toEqual([["cancel_resume_at_reset"]]);
	expect(relaunch).not.toHaveBeenCalled();
});

test("a successful switch cancels the old timer before selection and relaunches once", async () => {
	const steps: string[] = [];
	expect(
		await changeLimitedAccount({
			getLimit: () => scheduled,
			respond: (action) => steps.push(action),
			select: async () => steps.push("switch"),
			stillLimited: () => true,
			relaunch: async () => {
				steps.push("relaunch");
				return true;
			},
		}),
	).toBe(true);
	expect(steps).toEqual(["cancel_resume_at_reset", "switch", "relaunch"]);
});

test("two Codex seats on the same email remain distinct", () => {
	const email = "owner@example.com";
	const { choices } = chatAccountChoices(
		"codex",
		[],
		[login(null, { email }), login("studio", { email, sourceLabel: "Work" })],
		true,
		null,
	);
	expect(choices.map((a) => [a.key, a.name])).toEqual([
		["local:studio", "Work"],
	]);
});

test("a profile or credential pinned by the chat takes precedence over the host default", () => {
	expect(
		pinsChatAccount("claude", { CLAUDE_CONFIG_DIR: "/profiles/personal" }),
	).toBe(true);
	expect(pinsChatAccount("claude", { ANTHROPIC_API_KEY: "test" })).toBe(true);
	expect(pinsChatAccount("codex", { CODEX_HOME: "/profiles/other" })).toBe(
		true,
	);
	expect(
		pinsChatAccount("codex", { CLAUDE_CONFIG_DIR: "/profiles/personal" }),
	).toBe(false);
});

test("a new host default remains selectable when the limited chat uses a different login", () => {
	const accounts = chatAccountChoices(
		"codex",
		[],
		[login("old"), login("new")],
		true,
		"new",
		{ kind: "local", selection: "old" },
	);
	expect(accounts.current).toBe("old");
	expect(accounts.defaultName).toBe("new");
	expect(accounts.choices.map((c) => c.key)).toEqual(["local:new"]);
});

test("a managed default is selectable while the limited chat is still on the system login", () => {
	const accounts = chatAccountChoices(
		"codex",
		[routerLogin("Studio", { isDefault: true })],
		[login(null)],
		false,
		null,
		{ kind: "local", selection: null },
	);
	expect(accounts.current).toBe("system");
	expect(accounts.currentIsDefault).toBe(false);
	expect(accounts.defaultName).toBe("Studio");
	expect(accounts.choices.map((c) => c.key)).toEqual(["router:Studio"]);
});

test("a later cancellation wins over restoring a failed switch", async () => {
	let limit = scheduled;
	const respond = mock((_action: string) => {
		limit = { resumeAtReset: false, revision: limit.revision + 1 };
	});
	await expect(
		changeLimitedAccount({
			getLimit: () => limit,
			respond,
			select: async () => {
				limit = { resumeAtReset: false, revision: limit.revision + 1 };
				throw new Error("offline");
			},
			stillLimited: () => true,
			relaunch: async () => true,
		}),
	).rejects.toThrow("offline");
	expect(respond.mock.calls).toEqual([["cancel_resume_at_reset"]]);
});

test("switching the default to local leaves the system login available to a managed chat", () => {
	const accounts = chatAccountChoices(
		"codex",
		[routerLogin("Work", { isDefault: true, status: "limit_reached" })],
		[login(null)],
		true,
		null,
		{ kind: "router" },
	);
	expect(accounts.current).toBe("Work");
	expect(accounts.defaultName).toBe("system");
	expect(accounts.choices.map((c) => c.key)).toEqual(["local:"]);
});

test("a workspace seat and a personal plan with one email can switch across sources", () => {
	const email = "owner@example.com";
	const accounts = chatAccountChoices(
		"codex",
		[routerLogin("Work", { isDefault: true, email, plan: "team" })],
		[login(null, { email, plan: "plus" })],
		false,
		null,
	);
	expect(accounts.choices.map((c) => c.key)).toEqual(["local:"]);
});

test("two profiles sharing the same quota are not alternatives", () => {
	const quotaIdentity = "seat";
	const accounts = chatAccountChoices(
		"codex",
		[],
		[login(null, { quotaIdentity }), login("copy", { quotaIdentity })],
		true,
		null,
	);
	expect(accounts.choices).toEqual([]);
});

test("a chat that becomes busy during selection keeps its scheduled resume", async () => {
	const respond = mock((_action: string) => {});
	const relaunch = mock(async () => true);
	await changeLimitedAccount({
		getLimit: () => scheduled,
		respond,
		select: async () => {},
		stillLimited: () => false,
		relaunch,
	});
	expect(relaunch).not.toHaveBeenCalled();
	expect(respond.mock.calls).toEqual([
		["cancel_resume_at_reset"],
		["resume_at_reset"],
	]);
});
